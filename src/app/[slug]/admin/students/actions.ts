'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { guardians, memberships, students, users } from '@/db/schema';
import { collectPayment } from '@/lib/fees';
import { createStudent, studentSchema, updateStudent } from '@/lib/students';
import { requireMember } from '@/lib/tenant';
import { errorText, hashPassword, passwordSchema, setPassword, UserError } from '@/lib/users';
import { instBase } from '@/lib/paths';

function back(slug: string, path: string, error: string) {
  redirect(`${instBase(slug)}/admin/students${path}` + (path.includes('?') ? '&' : '?') + 'e=' + encodeURIComponent(error));
}

export async function admitStudent(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let id = '', error = '';
  try {
    const s = await createStudent(inst.id, studentSchema.parse(Object.fromEntries(fd)));
    id = s.id;
  } catch (e) {
    error = errorText(e);
  }
  if (error) back(slug, '/new', error);
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/students/${id}?new=1`);
}

export async function editStudent(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '';
  try {
    await updateStudent(inst.id, id, studentSchema.parse(Object.fromEntries(fd)));
  } catch (e) {
    error = errorText(e);
  }
  if (error) back(slug, `/${id}/edit`, error);
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/students/${id}?saved=1`);
}

/** শিক্ষার্থী প্রতিষ্ঠান ছেড়ে গেলে / ফিরে এলে */
export async function setStudentStatus(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const status = z.enum(['active', 'left', 'graduated']).parse(fd.get('status'));
  await db.update(students).set({ status }).where(and(eq(students.id, id), eq(students.institutionId, inst.id)));
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/students/${id}?saved=1`);
}

/**
 * অভিভাবকের লগইন চালু: অভিভাবকের মোবাইল নম্বরই লগইন আইডি।
 * ওই নম্বরে আগে থেকে অ্যাকাউন্ট থাকলে (যেমন তিনি শিক্ষকও) সেটাই যুক্ত হয়, পাসওয়ার্ড বদলায় না।
 * নতুন হলে অ্যাডমিনের দেওয়া অস্থায়ী পাসওয়ার্ড — প্রথম লগইনে নিজেরটা বানাতে হবে।
 */
export async function enableGuardianLogin(slug: string, studentId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let msg = '', error = '';
  try {
    const s = await db.query.students.findFirst({ where: and(eq(students.id, studentId), eq(students.institutionId, inst.id)), with: { guardian: true } });
    if (!s) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
    const g = s.guardian;
    let u = await db.query.users.findFirst({ where: eq(users.phone, g.phone) });
    const password = String(fd.get('password') ?? '');
    if (!u) {
      passwordSchema.parse(password);
      [u] = await db.insert(users).values({ name: g.name, phone: g.phone, passwordHash: await hashPassword(password), mustChangePassword: true }).returning();
      msg = 'guardian-new';
    } else if (password && !g.userId && (await onlyGuardian(u.id))) {
      // শুধু অভিভাবক হিসেবে থাকা অ্যাকাউন্ট — অ্যাডমিন পাসওয়ার্ড রিসেট করতে পারেন
      await setPassword(u.id, passwordSchema.parse(password), true);
      msg = 'guardian-reset';
    } else {
      msg = 'guardian-linked';
    }
    await db.update(guardians).set({ userId: u.id }).where(eq(guardians.id, g.id));
  } catch (e) {
    error = errorText(e);
  }
  if (error) back(slug, `/${studentId}`, error);
  redirect(`${instBase(slug)}/admin/students/${studentId}?ok=${msg}`);
}

/** এই অ্যাকাউন্ট কি শুধু অভিভাবকের (কোনো প্রতিষ্ঠানের কর্মী বা প্ল্যাটফর্ম মালিক নয়)? */
async function onlyGuardian(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.isPlatformAdmin) return false;
  const m = await db.query.memberships.findFirst({ where: eq(memberships.userId, userId) });
  return !m;
}

/** অভিভাবকের পাসওয়ার্ড রিসেট (শুধু-অভিভাবক অ্যাকাউন্টের ক্ষেত্রে) */
export async function resetGuardianPassword(slug: string, studentId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '';
  try {
    const s = await db.query.students.findFirst({ where: and(eq(students.id, studentId), eq(students.institutionId, inst.id)), with: { guardian: true } });
    if (!s?.guardian.userId) throw new UserError('অভিভাবকের লগইন চালু করা নেই');
    if (!(await onlyGuardian(s.guardian.userId))) throw new UserError('এই নম্বরের অ্যাকাউন্টটি কর্মীরও — পাসওয়ার্ড "কর্মচারী ও লগইন" বা প্ল্যাটফর্ম থেকে রিসেট করুন');
    await setPassword(s.guardian.userId, passwordSchema.parse(fd.get('password')), true);
  } catch (e) {
    error = errorText(e);
  }
  if (error) back(slug, `/${studentId}`, error);
  redirect(`${instBase(slug)}/admin/students/${studentId}?ok=guardian-reset`);
}

const paySchema = z.object({
  studentId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  method: z.string().min(1),
  trxId: z.string().trim().optional(),
  note: z.string().trim().optional(),
});

export async function takePayment(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  const p = paySchema.safeParse(Object.fromEntries(fd));
  const invoiceIds = fd.getAll('inv').map(String);
  if (!p.success || !invoiceIds.length) redirect(`${instBase(slug)}/admin/students/${fd.get('studentId')}?e=` + encodeURIComponent('ইনভয়েস ও টাকার পরিমাণ দিন'));
  let paymentId = '';
  let error = '';
  try {
    const pay = await collectPayment({ institutionId: inst.id, ...p.data, invoiceIds, userId: session.uid });
    paymentId = pay.id;
  } catch (e) {
    error = e instanceof Error ? e.message : 'আদায় করা যায়নি';
  }
  if (error) redirect(`${instBase(slug)}/admin/students/${p.data.studentId}?e=` + encodeURIComponent(error));
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/receipts/${paymentId}`);
}
