'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { classes, files, guardians, invoices, sections, students } from '@/db/schema';
import { collectPayment } from '@/lib/fees';
import { MONTHS, normalizePhone, todayBD } from '@/lib/format';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { instBase } from '@/lib/paths';

const admitSchema = z.object({
  name: z.string().trim().min(2),
  nameEn: z.string().trim().optional(),
  gender: z.enum(['male', 'female']),
  sectionId: z.string().uuid(),
  dob: z.string().optional(),
  bloodGroup: z.string().optional(),
  religion: z.string().optional(),
  guardianName: z.string().trim().min(2),
  guardianPhone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/)),
  address: z.string().trim().optional(),
  discountPct: z.coerce.number().int().min(0).max(100),
  photoFileId: z.string().uuid().optional().or(z.literal('')),
});

export async function admitStudent(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const p = admitSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect(`${instBase(slug)}/admin/students/new?e=` + encodeURIComponent('তারকা চিহ্নিত ঘর ও মোবাইল নম্বর (১১ সংখ্যা) দেখুন'));
  const f = p.data;

  const year = await getCurrentYear(inst.id);
  if (!year) redirect(`${instBase(slug)}/admin/students/new?e=` + encodeURIComponent('চলতি শিক্ষাবর্ষ সেট করা নেই'));

  // শাখাটা যে এই প্রতিষ্ঠানেরই, তা যাচাই
  const sec = await db.query.sections.findFirst({ where: and(eq(sections.id, f.sectionId), eq(sections.institutionId, inst.id)) });
  if (!sec) redirect(`${instBase(slug)}/admin/students/new?e=` + encodeURIComponent('শাখা পাওয়া যায়নি'));
  const cls = (await db.query.classes.findFirst({ where: eq(classes.id, sec.classId) }))!;
  const siblings = await db.query.sections.findMany({ where: eq(sections.classId, cls.id), orderBy: (t, { asc }) => asc(t.name) });
  const secNo = siblings.findIndex((x) => x.id === sec.id) + 1;

  if (f.photoFileId) {
    const ph = await db.query.files.findFirst({ where: and(eq(files.id, f.photoFileId), eq(files.institutionId, inst.id)) });
    if (!ph) f.photoFileId = '';
  }

  // অভিভাবক: একই ফোন থাকলে সেটাই
  const [g] = await db.insert(guardians)
    .values({ institutionId: inst.id, name: f.guardianName, phone: f.guardianPhone })
    .onConflictDoUpdate({ target: [guardians.institutionId, guardians.phone], set: { name: f.guardianName } })
    .returning();

  // রোল ও আইডি — একসাথে দুজন ভর্তি হলে unique index-এ আটকাবে, তখন আবার চেষ্টা
  let student: typeof students.$inferSelect | undefined;
  for (let attempt = 0; attempt < 3 && !student; attempt++) {
    const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${students.roll}), 0) + 1`.mapWith(Number) })
      .from(students).where(and(eq(students.sectionId, sec.id), eq(students.yearId, year.id)));
    const code = `${year.name.slice(-2)}${String(cls.sortOrder + 1).padStart(2, '0')}${secNo}${String(next).padStart(3, '0')}`;
    try {
      [student] = await db.insert(students).values({
        institutionId: inst.id, yearId: year.id, classId: cls.id, sectionId: sec.id, guardianId: g.id,
        code, roll: next, name: f.name, nameEn: f.nameEn || null, gender: f.gender, dob: f.dob || null,
        religion: f.religion || null, bloodGroup: f.bloodGroup || null, address: f.address || null,
        discountPct: f.discountPct, photoFileId: f.photoFileId || null, admittedOn: todayBD(),
      }).returning();
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }

  // ভর্তি ফি + চলতি মাসের বেতন
  const today = todayBD();
  const [y, m] = [today.slice(0, 4), +today.slice(5, 7)];
  const inv = [
    { kind: 'admission' as const, ref: `admission-${year.name}`, label: 'ভর্তি / সেশন ফি', amount: cls.admissionFee },
    { kind: 'tuition' as const, ref: `tuition-${y}-${String(m).padStart(2, '0')}`, label: `মাসিক বেতন — ${MONTHS[m - 1]}`, amount: Math.round((cls.monthlyFee * (100 - f.discountPct)) / 100) },
  ].filter((i) => i.amount > 0);
  if (inv.length) {
    await db.insert(invoices).values(inv.map((i) => ({ ...i, institutionId: inst.id, studentId: student!.id, dueDate: today }))).onConflictDoNothing();
  }

  revalidatePath(`/${slug}/admin/students`);
  redirect(`${instBase(slug)}/admin/students/${student!.id}?new=1`);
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
