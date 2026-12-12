'use server';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { users } from '@/db/schema';
import { createSession, getSession } from '@/lib/auth';
import { homeFor } from '@/lib/home';
import { assertPhoneFree, errorText, passwordSchema, phoneSchema, setPassword, UserError } from '@/lib/users';

const back = (q: string) => redirect('/account?' + q);

export async function changeOwnPassword(fd: FormData) {
  const session = await getSession();
  if (!session) redirect('/login');
  let error = '';
  let forced = false;
  try {
    const p = z.object({ current: z.string().min(1), next: passwordSchema, confirm: z.string() }).parse(Object.fromEntries(fd));
    if (p.next !== p.confirm) throw new UserError('নতুন পাসওয়ার্ড দুবার একই হয়নি');
    if (p.next === p.current) throw new UserError('নতুন পাসওয়ার্ড আগেরটা থেকে আলাদা হতে হবে');
    const me = (await db.query.users.findFirst({ where: eq(users.id, session.uid) }))!;
    if (!(await bcrypt.compare(p.current, me.passwordHash))) throw new UserError('এখনকার পাসওয়ার্ড মেলেনি');
    forced = me.mustChangePassword;
    const v = await setPassword(me.id, p.next, false);
    await createSession(me.id, v!); // এই ডিভাইসে লগইন থাকে, বাকিগুলো থেকে লগআউট
  } catch (e) {
    error = errorText(e);
  }
  if (error) back('e=' + encodeURIComponent(error));
  // প্রথম লগইনের বাধ্যতামূলক পরিবর্তন হলে সোজা ড্যাশবোর্ডে
  if (forced) redirect(await homeFor(session.uid, session.platform));
  back('ok=pw');
}

export async function updateOwnProfile(fd: FormData) {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.mustChange) back('force=1');
  let error = '';
  try {
    const p = z.object({
      name: z.string().trim().min(2, 'নাম দিন'),
      phone: phoneSchema,
      email: z.union([z.literal(''), z.string().trim().toLowerCase().email('ইমেইল সঠিক নয়')]),
    }).parse(Object.fromEntries(fd));
    await assertPhoneFree(p.phone, session.uid);
    if (p.email) {
      const other = await db.query.users.findFirst({ where: eq(users.email, p.email) });
      if (other && other.id !== session.uid) throw new UserError('এই ইমেইলে আরেকটি অ্যাকাউন্ট আছে');
    }
    await db.update(users).set({ name: p.name, phone: p.phone, email: p.email || null }).where(eq(users.id, session.uid));
  } catch (e) {
    error = errorText(e);
  }
  if (error) back('e=' + encodeURIComponent(error));
  back('ok=profile');
}
