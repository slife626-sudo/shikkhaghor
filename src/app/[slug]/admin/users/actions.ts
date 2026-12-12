'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';
import { requireMember } from '@/lib/tenant';
import {
  addMember, assertPhoneFree, errorText, guardLastAdmin, onlyInInstitution, passwordSchema, phoneSchema, roleSchema,
  setPassword, UserError,
} from '@/lib/users';
import { instBase } from '@/lib/paths';

/** কাজ চালিয়ে সফল/ব্যর্থ বার্তা নিয়ে তালিকায় ফেরত */
async function run(slug: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}/admin/users`);
  redirect(`${instBase(slug)}/admin/users?` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}

/** সদস্যপদটা যে এই প্রতিষ্ঠানেরই, তা যাচাই */
async function membershipOf(instId: string, mid: string) {
  const m = await db.query.memberships.findFirst({ where: and(eq(memberships.id, mid), eq(memberships.institutionId, instId)) });
  if (!m) throw new UserError('পাওয়া যায়নি');
  return m;
}

export async function addStaff(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const p = z.object({
      name: z.string().trim().min(2, 'নাম দিন'),
      phone: phoneSchema,
      role: roleSchema,
      designation: z.string().trim().optional(),
      password: z.union([z.literal(''), passwordSchema]),
    }).parse(Object.fromEntries(fd));
    const { created } = await addMember({ institutionId: inst.id, ...p, password: p.password || undefined });
    return created ? 'added' : 'linked';
  });
}

export async function updateStaff(slug: string, mid: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const m = await membershipOf(inst.id, mid);
    if (m.userId === session.uid) throw new UserError('নিজের ভূমিকা নিজে বদলানো যায় না');
    const p = z.object({
      role: roleSchema,
      designation: z.string().trim().optional(),
      name: z.string().trim().min(2, 'নাম দিন').optional(),
      phone: phoneSchema.optional(),
    }).parse(Object.fromEntries(fd));
    await guardLastAdmin(m, p.role);
    await db.update(memberships).set({ role: p.role, designation: p.designation || null }).where(eq(memberships.id, m.id));
    // নাম ও নম্বর শুধু তাদের, যারা কেবল এই প্রতিষ্ঠানে আছেন
    if ((p.name || p.phone) && (await onlyInInstitution(m.userId, inst.id))) {
      if (p.phone) await assertPhoneFree(p.phone, m.userId);
      await db.update(users).set({ ...(p.name ? { name: p.name } : {}), ...(p.phone ? { phone: p.phone } : {}) }).where(eq(users.id, m.userId));
    }
    return 'saved';
  });
}

export async function resetStaffPassword(slug: string, mid: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const m = await membershipOf(inst.id, mid);
    if (m.userId === session.uid) throw new UserError('নিজের পাসওয়ার্ড "আমার অ্যাকাউন্ট" পাতা থেকে বদলান');
    if (!(await onlyInInstitution(m.userId, inst.id))) {
      throw new UserError('এই ব্যক্তি অন্য প্রতিষ্ঠানেও যুক্ত — পাসওয়ার্ড সিস্টেম পরিচালক রিসেট করবেন');
    }
    await setPassword(m.userId, passwordSchema.parse(fd.get('password')), true);
    return 'reset';
  });
}

export async function removeStaff(slug: string, mid: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const m = await membershipOf(inst.id, mid);
    if (m.userId === session.uid) throw new UserError('নিজেকে নিজে সরানো যায় না');
    await guardLastAdmin(m);
    await db.delete(memberships).where(eq(memberships.id, m.id));
    return 'removed';
  });
}
