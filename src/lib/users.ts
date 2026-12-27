import 'server-only';
import bcrypt from 'bcryptjs';
import { and, count, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { guardians, memberships, users } from '@/db/schema';
import { normalizePhone } from './format';
import { clearAttempts } from './throttle';

export const ROLE_LABEL = { admin: 'অ্যাডমিন', teacher: 'শিক্ষক', accountant: 'হিসাবরক্ষক' } as const;
export type MemberRole = keyof typeof ROLE_LABEL;

export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .pipe(z.string().regex(/^01\d{9}$/, 'মোবাইল নম্বর ১১ সংখ্যার হতে হবে (যেমন 01712345678)'));
export const passwordSchema = z.string().min(8, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে').max(100);
export const roleSchema = z.enum(['admin', 'teacher', 'accountant']);

/** ব্যবহারকারীর কাজের ভুল — বার্তাটা সরাসরি পর্দায় দেখানো যায় */
export class UserError extends Error {}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);

/**
 * পাসওয়ার্ড বসানো: সেশন সংস্করণ বাড়ে, ফলে ওই ব্যক্তি সব ডিভাইস থেকে লগআউট হন।
 * mustChange = true হলে পরের লগইনে নিজের নতুন পাসওয়ার্ড বানাতে বলা হয়।
 */
export async function setPassword(userId: string, password: string, mustChange: boolean) {
  const [u] = await db
    .update(users)
    .set({
      passwordHash: await hashPassword(password),
      mustChangePassword: mustChange,
      sessionVersion: sql`${users.sessionVersion} + 1`,
    })
    .where(eq(users.id, userId))
    .returning({ v: users.sessionVersion });
  await clearAttempts('login', userId);
  return u?.v;
}

/**
 * নিরাপত্তার নিয়ম: একজন মানুষ একাধিক প্রতিষ্ঠানে থাকতে পারেন (একই মোবাইল নম্বর)।
 * তাই প্রতিষ্ঠানের অ্যাডমিন শুধু তাদেরই পাসওয়ার্ড, নাম বা নম্বর বদলাতে পারবেন, যারা শুধু তার প্রতিষ্ঠানেই আছেন।
 * নইলে এক স্কুলের অ্যাডমিন অন্য স্কুলের অ্যাডমিনের অ্যাকাউন্ট দখল করে ফেলতে পারতেন।
 * অন্য প্রতিষ্ঠানেও থাকা ব্যক্তির ক্ষেত্রে এসব কাজ প্ল্যাটফর্ম মালিক করবেন।
 */
export async function onlyInInstitution(userId: string, institutionId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.isPlatformAdmin) return false;
  const ms = await db.select({ i: memberships.institutionId }).from(memberships).where(eq(memberships.userId, userId));
  if (!ms.length || ms.some((m) => m.i !== institutionId)) return false;
  // অন্য প্রতিষ্ঠানে অভিভাবক হিসেবে যুক্ত থাকলেও নয় — তাঁকে কর্মী বানিয়ে পাসওয়ার্ড বদলানো ঠেকাতে
  return !(await db.query.guardians.findFirst({ where: and(eq(guardians.userId, userId), ne(guardians.institutionId, institutionId)) }));
}

export async function adminCount(institutionId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(memberships)
    .where(and(eq(memberships.institutionId, institutionId), eq(memberships.role, 'admin')));
  return r.n;
}

/**
 * প্রতিষ্ঠানে কাউকে যোগ করা।
 * নম্বরটা নতুন হলে অ্যাকাউন্ট তৈরি হয় (প্রথম লগইনে পাসওয়ার্ড বদলাতে হবে);
 * আগে থেকে থাকলে শুধু এই প্রতিষ্ঠানের সদস্যপদ যোগ হয়, তার নাম-পাসওয়ার্ড বদলায় না।
 */
export async function addMember(o: {
  institutionId: string; name: string; phone: string; role: MemberRole; designation?: string | null; password?: string;
}) {
  let user = await db.query.users.findFirst({ where: eq(users.phone, o.phone) });
  let created = false;
  if (!user) {
    if (!o.password) throw new UserError('নতুন ব্যক্তির জন্য প্রথম পাসওয়ার্ড দিন');
    [user] = await db.insert(users).values({
      name: o.name, phone: o.phone, passwordHash: await hashPassword(o.password), mustChangePassword: true,
    }).returning();
    created = true;
  }
  const exists = await db.query.memberships.findFirst({
    where: and(eq(memberships.userId, user.id), eq(memberships.institutionId, o.institutionId)),
  });
  if (exists) throw new UserError('এই নম্বরের ব্যক্তি আগে থেকেই এই প্রতিষ্ঠানে আছেন');
  await db.insert(memberships).values({
    userId: user.id, institutionId: o.institutionId, role: o.role, designation: o.designation || null,
  });
  return { created };
}

/** সদস্যপদ বদলানো/সরানোর আগে: শেষ অ্যাডমিনকে সরানো বা নামানো যাবে না */
export async function guardLastAdmin(membership: { role: string; institutionId: string }, newRole?: string) {
  if (membership.role !== 'admin' || newRole === 'admin') return;
  if ((await adminCount(membership.institutionId)) <= 1) {
    throw new UserError('প্রতিষ্ঠানে অন্তত একজন অ্যাডমিন থাকতে হবে — আগে আরেকজনকে অ্যাডমিন করুন');
  }
}

/** মোবাইল নম্বর বদলানো — অন্য কারও নম্বরের সাথে মিলে গেলে আটকায় */
export async function assertPhoneFree(phone: string, exceptUserId: string) {
  const other = await db.query.users.findFirst({ where: eq(users.phone, phone) });
  if (other && other.id !== exceptUserId) throw new UserError('এই মোবাইল নম্বরে আরেকটি অ্যাকাউন্ট আছে');
}

/** redirect-এর জন্য ভুলের বার্তা */
export function errorText(e: unknown) {
  if (e instanceof UserError) return e.message;
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? 'ফর্মের তথ্য সঠিক নয়';
  console.error(e);
  return 'কাজটা করা যায়নি, আবার চেষ্টা করুন';
}
