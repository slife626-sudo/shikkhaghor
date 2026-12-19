'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { classes, exams } from '@/db/schema';
import { examSeatplans } from '@/db/schema-extra';
import { instBase } from '@/lib/paths';
import { parseRooms } from '@/lib/seatplan';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/** কক্ষের তালিকা আর কোন শ্রেণিগুলো একসাথে বসবে */
export async function saveSeatPlan(slug: string, examId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const back = `${instBase(slug)}/admin/exams/${examId}/seats`;
  let url = back;
  try {
    const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
    if (!ex) throw new UserError('পরীক্ষা পাওয়া যায়নি');
    const rooms = parseRooms(String(fd.get('rooms') ?? ''));
    if (!rooms.length) throw new UserError('অন্তত একটা কক্ষ লিখুন');
    const all = await db.select({ id: classes.id }).from(classes).where(eq(classes.institutionId, inst.id));
    const ok = new Set(all.map((c) => c.id));
    const classIds = fd.getAll('cls').map(String).filter((x) => ok.has(x));
    if (!classIds.length) throw new UserError('অন্তত একটা শ্রেণি বাছাই করুন');
    await db.insert(examSeatplans).values({ examId: ex.id, institutionId: inst.id, rooms, classIds })
      .onConflictDoUpdate({ target: examSeatplans.examId, set: { rooms, classIds, updatedAt: sql`now()` } });
    url = `${back}?ok=1`;
  } catch (e) {
    url = `${back}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(back);
  redirect(url);
}
