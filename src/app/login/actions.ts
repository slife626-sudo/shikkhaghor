'use server';
import bcrypt from 'bcryptjs';
import { eq, or } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { users } from '@/db/schema';
import { createSession, destroySession } from '@/lib/auth';
import { normalizePhone } from '@/lib/format';
import { homeFor } from '@/lib/home';
import { isLocalPath } from '@/lib/safe-next';
import { startAttempt } from '@/lib/throttle';

export async function login(fd: FormData) {
  const id = String(fd.get('id') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  const next = String(fd.get('next') ?? '');
  if (!id || !password) redirect('/login?e=1');

  const phone = normalizePhone(id);
  const user = await db.query.users.findFirst({
    where: or(eq(users.email, id.toLowerCase()), phone.length >= 10 ? eq(users.phone, phone) : undefined),
  });
  const t = await startAttempt('login', user ? { id: user.id } : { typed: phone.length >= 10 ? phone : id.toLowerCase() });
  if (!t.ok) redirect('/login?e=wait');
  const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !ok) redirect('/login?e=1');

  await t.success();
  await createSession(user.id, user.sessionVersion);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

  // অ্যাডমিন পাসওয়ার্ড রিসেট করে দিলে প্রথম লগইনে নিজের পাসওয়ার্ড বানাতে হবে
  if (user.mustChangePassword) redirect('/account?force=1');

  // শুধু নিজের সাইটের ভেতরের পথে ফেরত পাঠাই (open redirect ঠেকাতে)
  // প্ল্যাটফর্ম পাতা থেকে লগইনে এলেও প্রতিষ্ঠানের ড্যাশবোর্ডে যাবেন; প্ল্যাটফর্ম লাগলে /platform নিজে খুলবেন
  if (isLocalPath(next) && !next.startsWith('/platform')) redirect(next);
  redirect(await homeFor(user.id, user.isPlatformAdmin));
}

export async function logout() {
  await destroySession();
  redirect('/login');
}
