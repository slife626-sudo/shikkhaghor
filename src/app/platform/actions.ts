'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { institutions, memberships, users } from '@/db/schema';
import { normalizePhone, todayBD } from '@/lib/format';
import { createInstitution } from '@/lib/setup';
import { requirePlatform } from '@/lib/tenant';
import {
  addMember, assertPhoneFree, errorText, guardLastAdmin, passwordSchema, phoneSchema, roleSchema, setPassword, UserError,
} from '@/lib/users';

const schema = z.object({
  name: z.string().trim().min(2),
  type: z.enum(['school', 'college', 'alia', 'qawmi', 'coaching']),
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  headName: z.string().trim().optional(),
  adminName: z.string().trim().min(2),
  adminPhone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/, 'মোবাইল নম্বর ১১ সংখ্যার হতে হবে')),
  adminPassword: z.string().min(8),
});

export async function addInstitution(fd: FormData) {
  await requirePlatform();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect('/platform?e=' + encodeURIComponent('ফর্মের তথ্য সঠিক নয়: ' + p.error.issues.map((i) => i.path.join('.')).join(', ')));
  const exists = await db.query.institutions.findFirst({ where: eq(institutions.slug, p.data.slug) });
  if (exists) redirect('/platform?e=' + encodeURIComponent('এই ওয়েব ঠিকানা আগেই নেওয়া হয়েছে'));
  let error = '';
  try {
    await createInstitution({ ...p.data, year: +todayBD().slice(0, 4) });
  } catch (e) {
    error = e instanceof Error ? e.message : 'তৈরি করা যায়নি';
  }
  if (error) redirect('/platform?e=' + encodeURIComponent(error));
  revalidatePath('/platform');
  redirect('/platform?ok=1');
}

export async function setStatus(fd: FormData) {
  await requirePlatform();
  const status = z.enum(['trial', 'active', 'suspended']).parse(fd.get('status'));
  await db.update(institutions).set({ status }).where(eq(institutions.id, String(fd.get('id'))));
  revalidatePath('/platform');
}

/* ---------------- ব্যবহারকারী ব্যবস্থাপনা (শুধু প্ল্যাটফর্ম মালিক) ---------------- */

/** শুধু /platform-এর ভেতরের পথে ফেরত */
function safeBack(back: string) {
  return back.startsWith('/platform') ? back : '/platform';
}

async function run(back: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  const to = safeBack(back);
  revalidatePath(to);
  redirect(to + '?' + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}

export async function platformAddMember(institutionId: string, back: string, fd: FormData) {
  await requirePlatform();
  await run(back, async () => {
    const p = z.object({
      name: z.string().trim().min(2, 'নাম দিন'), phone: phoneSchema, role: roleSchema,
      designation: z.string().trim().optional(), password: z.union([z.literal(''), passwordSchema]),
    }).parse(Object.fromEntries(fd));
    const { created } = await addMember({ institutionId, ...p, password: p.password || undefined });
    return created ? 'added' : 'linked';
  });
}

export async function platformSetRole(mid: string, back: string, fd: FormData) {
  await requirePlatform();
  await run(back, async () => {
    const m = await db.query.memberships.findFirst({ where: eq(memberships.id, mid) });
    if (!m) throw new UserError('পাওয়া যায়নি');
    const role = roleSchema.parse(fd.get('role'));
    await guardLastAdmin(m, role);
    await db.update(memberships).set({ role }).where(eq(memberships.id, mid));
    return 'saved';
  });
}

export async function platformRemoveMember(mid: string, back: string) {
  await requirePlatform();
  await run(back, async () => {
    const m = await db.query.memberships.findFirst({ where: eq(memberships.id, mid) });
    if (!m) throw new UserError('পাওয়া যায়নি');
    await guardLastAdmin(m);
    await db.delete(memberships).where(and(eq(memberships.id, mid), eq(memberships.institutionId, m.institutionId)));
    return 'removed';
  });
}

export async function platformResetPassword(userId: string, back: string, fd: FormData) {
  const session = await requirePlatform();
  await run(back, async () => {
    if (userId === session.uid) throw new UserError('নিজের পাসওয়ার্ড "আমার অ্যাকাউন্ট" পাতা থেকে বদলান');
    await setPassword(userId, passwordSchema.parse(fd.get('password')), true);
    return 'reset';
  });
}

export async function platformUpdateUser(userId: string, back: string, fd: FormData) {
  await requirePlatform();
  await run(back, async () => {
    const p = z.object({ name: z.string().trim().min(2, 'নাম দিন'), phone: phoneSchema }).parse(Object.fromEntries(fd));
    await assertPhoneFree(p.phone, userId);
    await db.update(users).set({ name: p.name, phone: p.phone }).where(eq(users.id, userId));
    return 'saved';
  });
}
