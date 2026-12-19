'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db, withTx } from '@/db';
import { classes, exams, subjects } from '@/db/schema';
import { examSchedule } from '@/db/schema-extra';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';
import { assertOpenYear } from '@/lib/years';

const okDate = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x);
const okTime = (x: string) => (/^\d{2}:\d{2}$/.test(x) ? x : null);

/** একটা শ্রেণির বিষয়ভিত্তিক তারিখ ও সময় (তারিখ খালি = সেই বিষয়ের পরীক্ষা নেই) */
export async function saveSchedule(slug: string, examId: string, classId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const back = `${instBase(slug)}/admin/exams/${examId}/schedule?c=${classId}`;
  let url = back;
  try {
    const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
    const cl = await db.query.classes.findFirst({ where: and(eq(classes.id, classId), eq(classes.institutionId, inst.id)) });
    if (!ex || !cl) throw new UserError('পরীক্ষা বা শ্রেণি পাওয়া যায়নি');
    await assertOpenYear(inst.id, ex.yearId);
    const subs = await db.select({ id: subjects.id }).from(subjects).where(eq(subjects.classId, cl.id));
    const ds = okTime(String(fd.get('defStart') ?? '')), de = okTime(String(fd.get('defEnd') ?? ''));
    const rows = subs.flatMap((s) => {
      const d = String(fd.get(`d_${s.id}`) ?? '');
      if (!okDate(d)) return [];
      return [{
        institutionId: inst.id, examId: ex.id, classId: cl.id, subjectId: s.id, examDate: d,
        startTime: okTime(String(fd.get(`s_${s.id}`) ?? '')) ?? ds, endTime: okTime(String(fd.get(`e_${s.id}`) ?? '')) ?? de,
      }];
    });
    await withTx(async (tx) => {
      await tx.delete(examSchedule).where(and(eq(examSchedule.examId, ex.id), eq(examSchedule.classId, cl.id)));
      if (rows.length) await tx.insert(examSchedule).values(rows);
    });
    url = `${back}&ok=1`;
  } catch (e) {
    url = `${back}&e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(`${instBase(slug)}/admin/exams/${examId}`);
  redirect(url);
}
