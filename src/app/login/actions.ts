'use server';
import bcrypt from 'bcryptjs';
import { eq, or } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions, memberships, users } from '@/db/schema';
import { createSession, destroySession } from '@/lib/auth';
import { normalizePhone } from '@/lib/format';
import { instBase } from '@/lib/paths';

export async function login(fd: FormData) {
  const id = String(fd.get('id') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  const next = String(fd.get('next') ?? '');
  if (!id || !password) redirect('/login?e=1');

  const phone = normalizePhone(id);
  const user = await db.query.users.findFirst({
    where: or(eq(users.email, id.toLowerCase()), phone.length >= 10 ? eq(users.phone, phone) : undefined),
  });
  const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !ok) redirect('/login?e=1');

  await createSession(user.id, user.sessionVersion);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

  // অ্যাডমিন পাসওয়ার্ড রিসেট করে দিলে প্রথম লগইনে নিজের পাসওয়ার্ড বানাতে হবে
  if (user.mustChangePassword) redirect('/account?force=1');

  // শুধু নিজের সাইটের ভেতরের পথে ফেরত পাঠাই (open redirect ঠেকাতে)
  if (next.startsWith('/') && !next.startsWith('//')) redirect(next);
  if (user.isPlatformAdmin) redirect('/platform');
  const m = await db
    .select({ slug: institutions.slug })
    .from(memberships)
    .innerJoin(institutions, eq(institutions.id, memberships.institutionId))
    .where(eq(memberships.userId, user.id))
    .limit(1);
  redirect(m[0] ? `${instBase(m[0].slug)}/admin` : '/');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}
