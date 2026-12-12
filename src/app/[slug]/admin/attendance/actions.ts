'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { attendance, students } from '@/db/schema';
import { allowedSections } from '@/lib/attendance';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export async function saveAttendance(slug: string, sectionId: string, date: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const back = `${instBase(slug)}/admin/attendance?s=${sectionId}&d=${date}`;
  const today = todayBD();

  // যাচাই: তারিখ ঠিক আছে, শাখাটা এই ব্যক্তির জন্য খোলা
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) redirect(back + '&e=' + encodeURIComponent('ভবিষ্যতের তারিখে হাজিরা নেওয়া যায় না'));
  const oldLimit = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  if (ctx.role !== 'admin' && date < oldLimit) redirect(back + '&e=' + encodeURIComponent('৭ দিনের বেশি পুরোনো হাজিরা শুধু অ্যাডমিন বদলাতে পারেন'));
  if (!(await allowedSections(ctx)).some((s) => s.id === sectionId)) redirect(back + '&e=' + encodeURIComponent('এই শাখার হাজিরা নেওয়ার অনুমতি নেই'));

  const list = await db.select({ id: students.id }).from(students)
    .where(and(eq(students.institutionId, ctx.inst.id), eq(students.sectionId, sectionId), eq(students.status, 'active')));
  const rows = list
    .map((s) => ({ studentId: s.id, status: String(fd.get(`s_${s.id}`) ?? '') }))
    .filter((r): r is { studentId: string; status: 'P' | 'A' | 'L' } => ['P', 'A', 'L'].includes(r.status));
  if (rows.length < list.length) redirect(back + '&e=' + encodeURIComponent('সবার হাজিরা দেওয়া হয়নি'));

  if (rows.length) {
    // একটা কোয়েরিতে সবার — আগে থাকলে হালনাগাদ
    await db.insert(attendance)
      .values(rows.map((r) => ({ ...r, institutionId: ctx.inst.id, date, markedBy: ctx.session.uid })))
      .onConflictDoUpdate({
        target: [attendance.studentId, attendance.date],
        set: { status: sql`excluded.status`, markedBy: sql`excluded.marked_by` },
      });
  }
  // TODO (SMS মডিউল): অনুপস্থিতদের অভিভাবককে SMS

  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(back + '&ok=' + rows.filter((r) => r.status === 'A').length);
}
