import 'server-only';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { guardians, memberships, users } from '@/db/schema';
import { hashPassword, passwordSchema, setPassword } from './users';

export type LinkResult = 'new' | 'reset' | 'linked';

/** এই অ্যাকাউন্ট কি শুধু অভিভাবকের (কোনো প্রতিষ্ঠানের কর্মী বা প্ল্যাটফর্ম মালিক নয়)? */
async function onlyGuardian(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.isPlatformAdmin) return false;
  return !(await db.query.memberships.findFirst({ where: eq(memberships.userId, userId) }));
}

/**
 * অভিভাবকের লগইন চালু (শিক্ষার্থীর প্রোফাইলের "লগইন চালু করুন"-এর একই নিয়ম):
 * মোবাইল নম্বরই লগইন আইডি। ওই নম্বরে আগে থেকে অ্যাকাউন্ট থাকলে সেটাই যুক্ত হয়;
 * কর্মী বা প্ল্যাটফর্ম মালিকের অ্যাকাউন্টের পাসওয়ার্ড কখনো বদলায় না।
 */
export async function linkGuardianLogin(g: { id: string; name: string; phone: string; userId: string | null }, password: string): Promise<LinkResult> {
  let u = await db.query.users.findFirst({ where: eq(users.phone, g.phone) });
  let res: LinkResult = 'linked';
  if (!u) {
    passwordSchema.parse(password);
    [u] = await db.insert(users).values({ name: g.name, phone: g.phone, passwordHash: await hashPassword(password), mustChangePassword: true }).returning();
    res = 'new';
  } else if (password && !g.userId && (await onlyGuardian(u.id))) {
    await setPassword(u.id, passwordSchema.parse(password), true);
    res = 'reset';
  }
  await db.update(guardians).set({ userId: u.id }).where(eq(guardians.id, g.id));
  return res;
}
