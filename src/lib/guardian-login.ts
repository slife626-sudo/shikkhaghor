import 'server-only';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import { guardians, memberships, users } from '@/db/schema';
import { hashPassword, passwordSchema, setPassword } from './users';

export type LinkResult = 'new' | 'reset' | 'linked';

/**
 * এই অ্যাকাউন্ট কি শুধু এই প্রতিষ্ঠানের অভিভাবকের (কোথাও কর্মী নন, প্ল্যাটফর্ম মালিক নন, অন্য প্রতিষ্ঠানে অভিভাবকও নন)?
 * অন্য প্রতিষ্ঠানেও যুক্ত থাকলে পাসওয়ার্ড রিসেট শুধু প্ল্যাটফর্ম মালিক করতে পারেন — নইলে এক প্রতিষ্ঠানের
 * অ্যাডমিন একই মোবাইল নম্বর বসিয়ে অন্য প্রতিষ্ঠানের সন্তানের তথ্য দেখতে পারতেন।
 */
export async function onlyGuardian(userId: string, institutionId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.isPlatformAdmin) return false;
  if (await db.query.memberships.findFirst({ where: eq(memberships.userId, userId) })) return false;
  return !(await db.query.guardians.findFirst({ where: and(eq(guardians.userId, userId), ne(guardians.institutionId, institutionId)) }));
}

/**
 * অভিভাবকের লগইন চালু (শিক্ষার্থীর প্রোফাইলের "লগইন চালু করুন"-এর একই নিয়ম):
 * মোবাইল নম্বরই লগইন আইডি। ওই নম্বরে আগে থেকে অ্যাকাউন্ট থাকলে সেটাই যুক্ত হয়;
 * কর্মী, প্ল্যাটফর্ম মালিক বা অন্য প্রতিষ্ঠানের অভিভাবকের অ্যাকাউন্টের পাসওয়ার্ড কখনো বদলায় না।
 */
export async function linkGuardianLogin(g: { id: string; name: string; phone: string; userId: string | null }, password: string, institutionId: string): Promise<LinkResult> {
  let u = await db.query.users.findFirst({ where: eq(users.phone, g.phone) });
  let res: LinkResult = 'linked';
  if (!u) {
    passwordSchema.parse(password);
    [u] = await db.insert(users).values({ name: g.name, phone: g.phone, passwordHash: await hashPassword(password), mustChangePassword: true }).returning();
    res = 'new';
  } else if (password && !g.userId && (await onlyGuardian(u.id, institutionId))) {
    await setPassword(u.id, passwordSchema.parse(password), true);
    res = 'reset';
  }
  await db.update(guardians).set({ userId: u.id }).where(eq(guardians.id, g.id));
  return res;
}
