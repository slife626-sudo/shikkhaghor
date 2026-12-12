'use server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db, withTx } from '@/db';
import { classes, marks, memberships, sections, students, subjects, teacherAssignments } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/* ---------- আলিয়া মাদ্রাসার প্রচলিত স্তর ও বিষয় (পরে প্রতিষ্ঠান নিজে বদলাতে পারবে) ---------- */
const SHISHU = ['কায়দা ও কুরআন', 'আরবি', 'বাংলা', 'ইংরেজি', 'গণিত'];
const EBTEDAYI = ['কুরআন মাজিদ ও তাজবিদ', 'আকাইদ ও ফিকহ', 'আরবি', 'বাংলা', 'ইংরেজি', 'গণিত', 'বাংলাদেশ ও বিশ্বপরিচয়', 'প্রাথমিক বিজ্ঞান'];
const DAKHIL = ['কুরআন মাজিদ ও তাজবিদ', 'হাদিস শরিফ', 'আকাইদ ও ফিকহ', 'আরবি প্রথম পত্র', 'আরবি দ্বিতীয় পত্র', 'বাংলা', 'ইংরেজি', 'গণিত', 'বিজ্ঞান', 'বাংলাদেশ ও বিশ্বপরিচয়', 'তথ্য ও যোগাযোগ প্রযুক্তি'];
const ALIM = ['আল কুরআন', 'আল হাদিস', 'ফিকহ ও উসুলুল ফিকহ', 'আরবি প্রথম পত্র', 'আরবি দ্বিতীয় পত্র', 'বাংলা', 'ইংরেজি', 'তথ্য ও যোগাযোগ প্রযুক্তি'];
const FAZIL = ['আল কুরআন', 'আল হাদিস', 'ফিকহ', 'আকাইদ', 'আরবি সাহিত্য', 'ইসলামের ইতিহাস'];
const KAMIL = ['সহিহ বুখারি', 'সহিহ মুসলিম', 'জামে তিরমিজি', 'সুনানে আবু দাউদ', 'উসুলুল হাদিস'];
const HIFZ = ['হিফজুল কুরআন', 'তাজবিদ ও মাখরাজ'];

const ALIA_PRESET: [string, string[]][] = [
  ['শিশু শ্রেণি', SHISHU],
  ...['১ম', '২য়', '৩য়', '৪র্থ', '৫ম'].map((n) => [`ইবতেদায়ি ${n}`, EBTEDAYI] as [string, string[]]),
  ...['৬ষ্ঠ', '৭ম', '৮ম', '৯ম', '১০ম'].map((n) => [`দাখিল ${n}`, DAKHIL] as [string, string[]]),
  ['আলিম ১ম বর্ষ', ALIM], ['আলিম ২য় বর্ষ', ALIM],
  ['ফাজিল ১ম বর্ষ', FAZIL], ['ফাজিল ২য় বর্ষ', FAZIL], ['ফাজিল ৩য় বর্ষ', FAZIL],
  ['কামিল ১ম বর্ষ', KAMIL], ['কামিল ২য় বর্ষ', KAMIL],
  ['হিফজ বিভাগ', HIFZ],
];

/* ---------- সাধারণ ---------- */
async function run(slug: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/academic?` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}
const money = z.coerce.number().int().min(0).max(1_000_000);
const name = z.string().trim().min(1, 'নাম দিন').max(80);

async function ownClass(instId: string, id: string) {
  const c = await db.query.classes.findFirst({ where: and(eq(classes.id, id), eq(classes.institutionId, instId)) });
  if (!c) throw new UserError('পাওয়া যায়নি');
  return c;
}

/* ---------- শ্রেণি ---------- */
export async function addClass(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const p = z.object({ name, sections: z.string().default('ক'), monthlyFee: money, admissionFee: money }).parse(Object.fromEntries(fd));
    const secs = [...new Set(p.sections.split(/[,،]/).map((s) => s.trim()).filter(Boolean))];
    const all = await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) });
    if (all.some((c) => c.name === p.name)) throw new UserError('এই নামে আগেই আছে');
    const template = all.length ? await db.query.subjects.findMany({ where: eq(subjects.classId, all[0].id), orderBy: asc(subjects.sortOrder) }) : [];
    await withTx(async (tx) => {
      const [c] = await tx.insert(classes).values({
        institutionId: inst.id, name: p.name, monthlyFee: p.monthlyFee, admissionFee: p.admissionFee,
        sortOrder: (all.at(-1)?.sortOrder ?? -1) + 1,
      }).returning();
      await tx.insert(sections).values((secs.length ? secs : ['ক']).map((s) => ({ institutionId: inst.id, classId: c.id, name: s })));
      if (template.length) {
        await tx.insert(subjects).values(template.map((s) => ({ institutionId: inst.id, classId: c.id, name: s.name, fullMarks: s.fullMarks, sortOrder: s.sortOrder })));
      }
    });
    return 'added';
  });
}

export async function loadPreset(slug: string) {
  const { inst } = await requireMember(slug, ['admin']);
  let added = 0;
  let error = '';
  try {
    const existing = await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) });
    const have = new Set(existing.map((c) => c.name));
    const todo = ALIA_PRESET.filter(([n]) => !have.has(n));
    await withTx(async (tx) => {
      for (const [n, subs] of todo) {
        const [c] = await tx.insert(classes).values({ institutionId: inst.id, name: n, monthlyFee: 0, admissionFee: 0, sortOrder: 0 }).returning();
        await tx.insert(sections).values({ institutionId: inst.id, classId: c.id, name: 'ক' });
        await tx.insert(subjects).values(subs.map((s, j) => ({ institutionId: inst.id, classId: c.id, name: s, sortOrder: j })));
      }
      // ক্রম ঠিক করা: তালিকার স্তরগুলো আগে, তালিকার বাইরের নিজস্ব শ্রেণিগুলো শেষে
      const all = await tx.select().from(classes).where(eq(classes.institutionId, inst.id));
      const order = new Map(ALIA_PRESET.map(([n], i) => [n, i]));
      const sorted = all.sort((a, b) => (order.get(a.name) ?? 1000 + a.sortOrder) - (order.get(b.name) ?? 1000 + b.sortOrder));
      for (const [i, c] of sorted.entries()) {
        if (c.sortOrder !== i) await tx.update(classes).set({ sortOrder: i }).where(eq(classes.id, c.id));
      }
    });
    added = todo.length;
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/academic?` + (error ? 'e=' + encodeURIComponent(error) : `ok=preset&n=${added}`));
}

export async function updateClass(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, id);
    const p = z.object({ name, monthlyFee: money, admissionFee: money }).parse(Object.fromEntries(fd));
    await db.update(classes).set(p).where(eq(classes.id, c.id));
    return 'saved';
  });
}

export async function moveClass(slug: string, id: string, dir: number) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const all = await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) });
    const i = all.findIndex((c) => c.id === id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= all.length) return 'saved';
    [all[i], all[j]] = [all[j], all[i]];
    await withTx(async (tx) => {
      for (const [k, c] of all.entries()) await tx.update(classes).set({ sortOrder: k }).where(eq(classes.id, c.id));
    });
    return 'saved';
  });
}

export async function deleteClass(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, id);
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students).where(eq(students.classId, c.id));
    if (n) throw new UserError('এই শ্রেণিতে শিক্ষার্থী আছে — আগে তাদের অন্য শ্রেণিতে সরান');
    await db.delete(classes).where(eq(classes.id, c.id)); // শাখা ও বিষয় সাথে মুছে যায়
    return 'deleted';
  });
}

/* ---------- শাখা ---------- */
export async function addSection(slug: string, classId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, classId);
    const n = name.parse(fd.get('name'));
    const [row] = await db.insert(sections).values({ institutionId: inst.id, classId: c.id, name: n }).onConflictDoNothing().returning();
    if (!row) throw new UserError('এই নামে শাখা আগেই আছে');
    return 'added';
  });
}

export async function deleteSection(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const s = await db.query.sections.findFirst({ where: and(eq(sections.id, id), eq(sections.institutionId, inst.id)) });
    if (!s) throw new UserError('পাওয়া যায়নি');
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students).where(eq(students.sectionId, s.id));
    if (n) throw new UserError('এই শাখায় শিক্ষার্থী আছে');
    const [{ left }] = await db.select({ left: sql<number>`count(*)`.mapWith(Number) }).from(sections).where(eq(sections.classId, s.classId));
    if (left <= 1) throw new UserError('প্রতিটি শ্রেণিতে অন্তত একটা শাখা থাকতে হবে');
    await db.delete(sections).where(eq(sections.id, s.id));
    return 'deleted';
  });
}

/* ---------- বিষয় ---------- */
export async function addSubject(slug: string, classId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, classId);
    const p = z.object({ name, fullMarks: z.coerce.number().int().min(1).max(1000) }).parse(Object.fromEntries(fd));
    const [{ mx }] = await db.select({ mx: sql<number>`coalesce(max(${subjects.sortOrder}), -1)`.mapWith(Number) }).from(subjects).where(eq(subjects.classId, c.id));
    await db.insert(subjects).values({ institutionId: inst.id, classId: c.id, name: p.name, fullMarks: p.fullMarks, sortOrder: mx + 1 });
    return 'added';
  });
}

export async function updateSubject(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const p = z.object({ name, fullMarks: z.coerce.number().int().min(1).max(1000) }).parse(Object.fromEntries(fd));
    const r = await db.update(subjects).set(p).where(and(eq(subjects.id, id), eq(subjects.institutionId, inst.id))).returning({ id: subjects.id });
    if (!r.length) throw new UserError('পাওয়া যায়নি');
    return 'saved';
  });
}

export async function deleteSubject(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(marks).where(eq(marks.subjectId, id));
    if (n) throw new UserError('এই বিষয়ে পরীক্ষার নম্বর দেওয়া আছে, তাই মোছা যাবে না');
    await db.delete(subjects).where(and(eq(subjects.id, id), eq(subjects.institutionId, inst.id)));
    return 'deleted';
  });
}

/* ---------- শিক্ষকের দায়িত্ব ---------- */
export async function assignTeacher(slug: string, sectionId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const membershipId = String(fd.get('membershipId'));
    const subjectId = String(fd.get('subjectId'));
    const [s, m] = await Promise.all([
      db.query.sections.findFirst({ where: and(eq(sections.id, sectionId), eq(sections.institutionId, inst.id)) }),
      db.query.memberships.findFirst({ where: and(eq(memberships.id, membershipId), eq(memberships.institutionId, inst.id)) }),
    ]);
    if (!s || !m) throw new UserError('পাওয়া যায়নি');
    if (subjectId === 'class-teacher') {
      await db.delete(teacherAssignments).where(and(eq(teacherAssignments.sectionId, s.id), eq(teacherAssignments.isClassTeacher, true)));
      await db.insert(teacherAssignments).values({ institutionId: inst.id, membershipId: m.id, sectionId: s.id, isClassTeacher: true });
      return 'saved';
    }
    const sub = await db.query.subjects.findFirst({ where: and(eq(subjects.id, subjectId), eq(subjects.classId, s.classId)) });
    if (!sub) throw new UserError('বিষয় পাওয়া যায়নি');
    // এক শাখার এক বিষয়ে একজন শিক্ষক — নতুন বরাদ্দ আগেরটার জায়গা নেয়
    await db.delete(teacherAssignments).where(and(eq(teacherAssignments.sectionId, s.id), eq(teacherAssignments.subjectId, sub.id)));
    await db.insert(teacherAssignments).values({ institutionId: inst.id, membershipId: m.id, sectionId: s.id, subjectId: sub.id });
    return 'saved';
  });
}

export async function removeAssignment(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    await db.delete(teacherAssignments).where(and(eq(teacherAssignments.id, id), eq(teacherAssignments.institutionId, inst.id)));
    return 'deleted';
  });
}
