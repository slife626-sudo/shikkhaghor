'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { admissionApplications } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { createStudent, studentSchema } from '@/lib/students';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

export async function admitApplication(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '', sid = '';
  // দুবার চাপলে দুবার ভর্তি না হয় — আগে অবস্থা বদলে নিই
  const [a] = await db.update(admissionApplications).set({ status: 'admitted' })
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, 'new'))).returning();
  try {
    if (!a) throw new UserError('এই আবেদন আগেই নিষ্পত্তি হয়েছে');
    const s = await createStudent(inst.id, studentSchema.parse({
      name: a.studentName, gender: a.data.gender || 'male', sectionId: String(fd.get('sectionId') ?? ''), dob: a.data.dob || undefined,
      guardianName: a.guardianName, guardianPhone: a.phone, address: a.data.address || undefined, discountPct: 0,
    }));
    sid = s.id;
    await db.update(admissionApplications).set({ studentId: s.id }).where(eq(admissionApplications.id, a.id));
  } catch (e) {
    error = errorText(e);
    if (a) await db.update(admissionApplications).set({ status: 'new' }).where(eq(admissionApplications.id, a.id));
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/admissions?` + (error ? 'e=' + encodeURIComponent(error) : `ok=admitted&sid=${sid}`));
}

export async function rejectApplication(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await db.update(admissionApplications).set({ status: 'rejected' })
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, 'new')));
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/admissions?ok=rejected`);
}
