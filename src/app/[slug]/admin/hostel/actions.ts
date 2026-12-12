'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { hostelResidents, hostelRooms, invoices, students } from '@/db/schema';
import { MONTHS, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

async function run(slug: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/hostel?` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}
const roomSchema = z.object({
  name: z.string().trim().min(1, 'কক্ষের নাম দিন').max(60),
  capacity: z.coerce.number().int().min(1).max(200),
  monthlyFee: z.coerce.number().int().min(0).max(1_000_000),
});

export async function addRoom(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    await db.insert(hostelRooms).values({ ...roomSchema.parse(Object.fromEntries(fd)), institutionId: inst.id });
    return 'saved';
  });
}

export async function updateRoom(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    await db.update(hostelRooms).set(roomSchema.parse(Object.fromEntries(fd))).where(and(eq(hostelRooms.id, id), eq(hostelRooms.institutionId, inst.id)));
    return 'saved';
  });
}

export async function addResident(slug: string, roomId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  await run(slug, async () => {
    const studentId = String(fd.get('studentId') ?? '');
    const [room, s] = await Promise.all([
      db.query.hostelRooms.findFirst({ where: and(eq(hostelRooms.id, roomId), eq(hostelRooms.institutionId, inst.id)) }),
      db.query.students.findFirst({ where: and(eq(students.id, studentId), eq(students.institutionId, inst.id)) }),
    ]);
    if (!room || !s) throw new UserError('পাওয়া যায়নি');
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(hostelResidents)
      .where(and(eq(hostelResidents.roomId, room.id), eq(hostelResidents.active, true)));
    if (n >= room.capacity) throw new UserError('কক্ষে আর আসন খালি নেই');
    const already = await db.query.hostelResidents.findFirst({ where: and(eq(hostelResidents.studentId, s.id), eq(hostelResidents.active, true)) });
    if (already) throw new UserError('এই শিক্ষার্থী আগে থেকেই হোস্টেলে আছে');
    await db.insert(hostelResidents).values({ institutionId: inst.id, studentId: s.id, roomId: room.id, fromDate: todayBD() });
    return 'saved';
  });
}

export async function removeResident(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  await run(slug, async () => {
    await db.update(hostelResidents).set({ active: false, toDate: todayBD() })
      .where(and(eq(hostelResidents.id, id), eq(hostelResidents.institutionId, inst.id)));
    return 'saved';
  });
}

/** আবাসিকদের মাসিক হোস্টেল ফি-র ইনভয়েস (লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী বাদ) */
export async function generateHostelFees(slug: string, year: number, month: number) {
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  let made = 0, error = '';
  try {
    if (!(month >= 1 && month <= 12)) throw new UserError('ভুল মাস');
    const rows = await db.select({ sid: hostelResidents.studentId, fee: hostelRooms.monthlyFee, lillah: students.isLillah })
      .from(hostelResidents)
      .innerJoin(hostelRooms, eq(hostelRooms.id, hostelResidents.roomId))
      .innerJoin(students, eq(students.id, hostelResidents.studentId))
      .where(and(eq(hostelResidents.institutionId, inst.id), eq(hostelResidents.active, true), eq(students.status, 'active')));
    const mm = String(month).padStart(2, '0');
    const values = rows.filter((r) => r.fee > 0 && !r.lillah).map((r) => ({
      institutionId: inst.id, studentId: r.sid, kind: 'other' as const, ref: `hostel-${year}-${mm}`,
      label: `হোস্টেল ফি — ${MONTHS[month - 1]}`, amount: r.fee, dueDate: `${year}-${mm}-10`,
    }));
    if (values.length) made = (await db.insert(invoices).values(values).onConflictDoNothing().returning({ id: invoices.id })).length;
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/hostel?` + (error ? 'e=' + encodeURIComponent(error) : `ok=fees&n=${made}`));
}
