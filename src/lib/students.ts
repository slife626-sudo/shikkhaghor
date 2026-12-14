import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { classes, files, guardians, invoices, sections, students } from '@/db/schema';
import { MONTHS, normalizePhone, todayBD } from './format';
import { getCurrentYear } from './tenant';
import { UserError } from './users';

export const studentSchema = z.object({
  name: z.string().trim().min(2, 'শিক্ষার্থীর নাম দিন'),
  nameEn: z.string().trim().optional(),
  gender: z.enum(['male', 'female']),
  sectionId: z.string().uuid('শ্রেণি ও শাখা বাছাই করুন'),
  dob: z.string().optional(),
  bloodGroup: z.string().optional(),
  religion: z.string().optional(),
  guardianName: z.string().trim().min(2, 'অভিভাবকের নাম দিন'),
  guardianPhone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/, 'অভিভাবকের মোবাইল ১১ সংখ্যার হতে হবে')),
  address: z.string().trim().optional(),
  discountPct: z.coerce.number().int().min(0).max(100).default(0),
  photoFileId: z.string().uuid().optional().or(z.literal('')),
});
export type StudentInput = z.infer<typeof studentSchema>;

async function sectionInfo(institutionId: string, sectionId: string) {
  const sec = await db.query.sections.findFirst({ where: and(eq(sections.id, sectionId), eq(sections.institutionId, institutionId)) });
  if (!sec) throw new UserError('শাখা পাওয়া যায়নি');
  const cls = (await db.query.classes.findFirst({ where: eq(classes.id, sec.classId) }))!;
  const siblings = await db.query.sections.findMany({ where: eq(sections.classId, cls.id), orderBy: asc(sections.name) });
  return { sec, cls, secNo: siblings.findIndex((x) => x.id === sec.id) + 1 };
}

async function upsertGuardian(institutionId: string, name: string, phone: string) {
  const [g] = await db.insert(guardians)
    .values({ institutionId, name, phone })
    .onConflictDoUpdate({ target: [guardians.institutionId, guardians.phone], set: { name } })
    .returning();
  return g;
}

/**
 * নতুন শিক্ষার্থী: অভিভাবক (একই ফোন হলে ভাইবোন), রোল ও আইডি নিজে থেকে, ভর্তি ফি আর চলতি মাসের বেতনের ইনভয়েস।
 * হাতে ভর্তি আর অনলাইন আবেদন থেকে ভর্তি — দুটোই এটা ব্যবহার করে। noInvoices: প্রাথমিক ডাটা এন্ট্রি মোড।
 */
export async function createStudent(institutionId: string, f: StudentInput, opts: { noInvoices?: boolean } = {}) {
  const year = await getCurrentYear(institutionId);
  if (!year) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
  const { sec, cls, secNo } = await sectionInfo(institutionId, f.sectionId);

  let photo: string | null = null;
  if (f.photoFileId) {
    const ph = await db.query.files.findFirst({ where: and(eq(files.id, f.photoFileId), eq(files.institutionId, institutionId)) });
    photo = ph?.id ?? null;
  }
  const g = await upsertGuardian(institutionId, f.guardianName, f.guardianPhone);

  // রোল ও আইডি — একসাথে দুজন ভর্তি হলে unique index-এ আটকায়, তখন আবার চেষ্টা
  let student: typeof students.$inferSelect | undefined;
  for (let attempt = 0; attempt < 3 && !student; attempt++) {
    const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${students.roll}), 0) + 1`.mapWith(Number) })
      .from(students).where(and(eq(students.sectionId, sec.id), eq(students.yearId, year.id)));
    const code = `${year.name.slice(-2)}${String(cls.sortOrder + 1).padStart(2, '0')}${secNo}${String(next).padStart(3, '0')}`;
    try {
      [student] = await db.insert(students).values({
        institutionId, yearId: year.id, classId: cls.id, sectionId: sec.id, guardianId: g.id,
        code, roll: next, name: f.name, nameEn: f.nameEn || null, gender: f.gender, dob: f.dob || null,
        religion: f.religion || null, bloodGroup: f.bloodGroup || null, address: f.address || null,
        discountPct: f.discountPct, photoFileId: photo, admittedOn: todayBD(),
      }).returning();
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }

  const today = todayBD();
  const [y, m] = [today.slice(0, 4), +today.slice(5, 7)];
  const inv = [
    { kind: 'admission' as const, ref: `admission-${year.name}`, label: 'ভর্তি / সেশন ফি', amount: cls.admissionFee },
    { kind: 'tuition' as const, ref: `tuition-${y}-${String(m).padStart(2, '0')}`, label: `মাসিক বেতন — ${MONTHS[m - 1]}`, amount: Math.round((cls.monthlyFee * (100 - f.discountPct)) / 100) },
  ].filter((i) => i.amount > 0);
  // প্রাথমিক ডাটা এন্ট্রি মোডে (পুরোনো শিক্ষার্থীর তথ্য তোলা) কোনো ইনভয়েস নয়
  if (inv.length && !opts.noInvoices) {
    await db.insert(invoices).values(inv.map((i) => ({ ...i, institutionId, studentId: student!.id, dueDate: today }))).onConflictDoNothing();
  }
  return student!;
}

/** তথ্য সম্পাদনা — শাখা বদলালে নতুন শাখায় শেষ রোল পায়; আইডি বদলায় না */
export async function updateStudent(institutionId: string, id: string, f: StudentInput) {
  const s = await db.query.students.findFirst({ where: and(eq(students.id, id), eq(students.institutionId, institutionId)) });
  if (!s) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
  const { sec, cls } = await sectionInfo(institutionId, f.sectionId);
  const g = await upsertGuardian(institutionId, f.guardianName, f.guardianPhone);
  let roll = s.roll;
  if (sec.id !== s.sectionId) {
    const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${students.roll}), 0) + 1`.mapWith(Number) })
      .from(students).where(and(eq(students.sectionId, sec.id), eq(students.yearId, s.yearId)));
    roll = next;
  }
  let photo = s.photoFileId;
  if (f.photoFileId) {
    const ph = await db.query.files.findFirst({ where: and(eq(files.id, f.photoFileId), eq(files.institutionId, institutionId)) });
    if (ph) photo = ph.id;
  }
  await db.update(students).set({
    classId: cls.id, sectionId: sec.id, roll, guardianId: g.id, name: f.name, nameEn: f.nameEn || null, gender: f.gender,
    dob: f.dob || null, religion: f.religion || null, bloodGroup: f.bloodGroup || null, address: f.address || null,
    discountPct: f.discountPct, photoFileId: photo,
  }).where(eq(students.id, s.id));
}
