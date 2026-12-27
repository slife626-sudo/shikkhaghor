import 'server-only';
import { createHmac } from 'node:crypto';
import { eq, inArray, lt, or, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { db } from '@/db';
import { authAttempts } from '@/db/schema-extra';
import { isMissingTable } from './db-ready';
import { authSecret } from './secret';

/**
 * ভুল পাসওয়ার্ড/PIN-এর সীমা। সার্ভারলেসে প্রতিটি অনুরোধ আলাদা মেশিনে যেতে পারে, তাই গণনা ডেটাবেসে।
 *
 * তিনটা গণনা একসাথে:
 *   একই অ্যাকাউন্ট + একই নেটওয়ার্ক — ছোট সীমা (সাধারণ আন্দাজ)
 *   একই অ্যাকাউন্ট, যেকোনো নেটওয়ার্ক — বড় সীমা (অনেক জায়গা থেকে একসাথে আন্দাজ)
 *   একই নেটওয়ার্ক, যেকোনো অ্যাকাউন্ট — আরও বড় (প্রতিষ্ঠানের সবাই একই Wi-Fi-তে থাকেন)
 *
 * PIN মাত্র ৪ অঙ্কেরও হতে পারে (১০,০০০ সম্ভাবনা), তাই তার সীমা দিনে হিসাব করা।
 */
type Rule = { max: number; minutes: number };
const RULES = {
  login: { pair: { max: 8, minutes: 15 }, account: { max: 40, minutes: 15 }, ip: { max: 100, minutes: 15 } },
  pin: { pair: { max: 6, minutes: 15 }, account: { max: 20, minutes: 24 * 60 }, ip: { max: 60, minutes: 15 } },
} satisfies Record<string, Record<string, Rule>>;
export type ThrottleKind = keyof typeof RULES;

const hash = (v: string) => createHmac('sha256', authSecret()).update('throttle:' + v).digest('base64url').slice(0, 22);

async function clientIp() {
  const h = await headers();
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
}

/** একটা চেষ্টা গোনা — এক কোয়েরিতে, তাই একসাথে অনেক অনুরোধ পাঠিয়েও সীমা পার হওয়া যায় না */
async function hit(key: string, r: Rule) {
  const expired = sql`${authAttempts.expiresAt} <= now()`;
  const until = sql`now() + make_interval(mins => ${r.minutes}::int)`;
  const [row] = await db.insert(authAttempts).values({ key, count: 1, expiresAt: until })
    .onConflictDoUpdate({
      target: authAttempts.key,
      set: {
        count: sql`case when ${expired} then 1 else ${authAttempts.count} + 1 end`,
        expiresAt: sql`case when ${expired} then ${until} else ${authAttempts.expiresAt} end`,
      },
    })
    .returning({ n: authAttempts.count });
  return row.n <= r.max;
}

/**
 * পাসওয়ার্ড মেলানোর আগে ডাকতে হয়। ok = false হলে পাসওয়ার্ড না মিলিয়েই ফেরত দিন।
 * সফল হলে success() ডাকুন — ওই অ্যাকাউন্টের গণনা মুছে যায়।
 * who: ব্যবহারকারী/কর্মীর আইডি; অ্যাকাউন্ট না থাকলে যা লেখা হয়েছে (ডেটাবেসে হ্যাশ হয়ে থাকে)।
 */
export async function startAttempt(kind: ThrottleKind, who: { id: string } | { typed: string }) {
  const none = { ok: true, success: async () => {} };
  const ip = hash(await clientIp());
  const account = `${kind}:${'id' in who ? who.id : hash(who.typed)}`;
  const pair = `${account}|${ip}`, net = `${kind}-ip:${ip}`, r = RULES[kind];
  try {
    // একটা নেটওয়ার্ক আটকে গেলে তার বাকি চেষ্টা অ্যাকাউন্টের মোট গণনায় যোগ হয় না —
    // নইলে একজনই বারবার চেষ্টা করে আসল মালিককে আটকে রাখতে পারত
    const ok = (await hit(net, r.ip)) && (await hit(pair, r.pair)) && (await hit(account, r.account));
    if (Math.random() < 0.02) await db.delete(authAttempts).where(lt(authAttempts.expiresAt, sql`now() - interval '1 day'`));
    return {
      ok,
      success: async () => {
        await db.delete(authAttempts).where(inArray(authAttempts.key, [account, pair]));
        // সফল লগইন নেটওয়ার্কের গণনায় ধরা হয় না, তবে আগের ভুলগুলোও মোছে না
        await db.update(authAttempts).set({ count: sql`greatest(${authAttempts.count} - 1, 0)` }).where(eq(authAttempts.key, net));
      },
    };
  } catch (e) {
    // neon-update-13.sql এখনো চালানো হয়নি — লগইন বন্ধ না করে আগের মতো চলে
    if (isMissingTable(e)) { console.warn('auth_attempts টেবিল নেই — neon-update-13.sql চালান'); return none; }
    throw e;
  }
}

/** অ্যাডমিন পাসওয়ার্ড/PIN রিসেট করলে আটকে থাকা অ্যাকাউন্ট সাথে সাথে খুলে যায় */
export async function clearAttempts(kind: ThrottleKind, id: string) {
  const account = `${kind}:${id}`;
  try {
    await db.delete(authAttempts).where(or(eq(authAttempts.key, account), sql`starts_with(${authAttempts.key}, ${account + '|'})`));
  } catch (e) {
    if (!isMissingTable(e)) throw e;
  }
}
