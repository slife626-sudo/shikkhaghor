'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { hifzLogs, students } from '@/db/schema';
import { allowedSections } from '@/lib/attendance';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

const QUALITIES = ['excellent', 'good', 'fair', 'weak'] as const;

export async function saveHifz(slug: string, sectionId: string, date: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const back = `${instBase(slug)}/admin/hifz?s=${sectionId}&d=${date}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayBD()) redirect(back + '&e=' + encodeURIComponent('তারিখ সঠিক নয়'));
  if (!(await allowedSections(ctx)).some((s) => s.id === sectionId)) redirect(back + '&e=' + encodeURIComponent('এই শাখার অনুমতি নেই'));

  const list = await db.select({ id: students.id }).from(students)
    .where(and(eq(students.institutionId, ctx.inst.id), eq(students.sectionId, sectionId), eq(students.status, 'active')));
  const txt = (k: string) => String(fd.get(k) ?? '').trim().slice(0, 120) || null;
  const rows = list.map((s) => {
    const q = String(fd.get(`q_${s.id}`) ?? '');
    const paras = Math.max(0, Math.min(30, Math.round(Number(fd.get(`paras_${s.id}`) ?? 0) || 0)));
    return {
      institutionId: ctx.inst.id, studentId: s.id, date,
      sabak: txt(`sabak_${s.id}`), sabqi: txt(`sabqi_${s.id}`), amukhta: txt(`amukhta_${s.id}`),
      parasDone: paras, quality: (QUALITIES as readonly string[]).includes(q) ? (q as (typeof QUALITIES)[number]) : null,
      teacherId: ctx.session.uid,
    };
  }).filter((r) => r.sabak || r.sabqi || r.amukhta || r.quality);

  if (rows.length) {
    await db.insert(hifzLogs).values(rows).onConflictDoUpdate({
      target: [hifzLogs.studentId, hifzLogs.date],
      set: {
        sabak: sql`excluded.sabak`, sabqi: sql`excluded.sabqi`, amukhta: sql`excluded.amukhta`,
        parasDone: sql`excluded.paras_done`, quality: sql`excluded.quality`, teacherId: sql`excluded.teacher_id`,
      },
    });
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + '&ok=' + rows.length);
}
