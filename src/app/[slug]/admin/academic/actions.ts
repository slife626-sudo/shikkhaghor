'use server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db, withTx } from '@/db';
import { classes, institutions, marks, memberships, sections, students, subjects, teacherAssignments } from '@/db/schema';
import { resultEntries } from '@/db/schema-results';
import { ALIA_CLASSES } from '@/lib/alia';
import { getConfig } from '@/lib/config';
import { isMissingTable } from '@/lib/db-ready';
import { instBase } from '@/lib/paths';
import { need, permsFor } from '@/lib/perms-server';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/* আলিয়া মাদ্রাসার স্তর ও বিষয়: lib/alia.ts (শিশু শ্রেণি – কামিল, হিফজ) */
const ALIA_PRESET: [string, string[]][] = ALIA_CLASSES.map(([n, subs]): [string, string[]] => [n, subs]);

/* ---------- সাধারণ ---------- */
async function run(slug: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}/admin`, 'layout');
  // যে শ্রেণি খোলা ছিল সেটাতেই ফেরা
  let c = '';
  try { c = new URL((await headers()).get('referer') ?? '').searchParams.get('c') ?? ''; } catch { /* নেই */ }
  redirect(`${instBase(slug)}/admin/academic?` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok) + (c ? '&c=' + encodeURIComponent(c) : ''));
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
    // বিষয় কোথা থেকে আসবে: আগে সব শ্রেণিতে প্রথম শ্রেণির বিষয় কপি হতো (যেমন কামিলে শিশু শ্রেণির বিষয়) — এখন বেছে নেওয়া যায়
    const from = String(fd.get('copyFrom') ?? 'auto');
    const preset = inst.type === 'alia' ? ALIA_CLASSES.find(([n]) => n === p.name)?.[1] : undefined;
    let template: { name: string; fullMarks: number; sortOrder: number }[] = [];
    if (from !== 'none' && from !== 'auto' && all.some((c) => c.id === from)) {
      template = await db.query.subjects.findMany({ where: and(eq(subjects.classId, from), eq(subjects.institutionId, inst.id)), orderBy: asc(subjects.sortOrder) });
    } else if (from === 'auto' && preset) {
      template = preset.map((n, j) => ({ name: n, fullMarks: 100, sortOrder: j }));
    }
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

/** শ্রেণি সক্রিয় / নিষ্ক্রিয় — institutions.site.config.inactiveClasses (ডেটাবেস আপডেট লাগে না) */
export async function toggleClassActive(slug: string, id: string, on: boolean) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, id);
    const cur = new Set(getConfig(inst.site, inst.type).inactiveClasses);
    if (on) cur.delete(c.id); else cur.add(c.id);
    await db.update(institutions).set({
      site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${JSON.stringify({ inactiveClasses: [...cur] })}::jsonb)`,
    }).where(eq(institutions.id, inst.id));
    return on ? 'activated' : 'deactivated';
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
  const pm = await permsFor(slug, ['admin']); // কে মুছতে পারবেন: কনফিগারেশন → অনুমতি
  const { inst } = pm;
  await run(slug, async () => {
    need(pm, 'otherDelete');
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
  const pm = await permsFor(slug, ['admin']); // কে মুছতে পারবেন: কনফিগারেশন → অনুমতি
  const { inst } = pm;
  await run(slug, async () => {
    need(pm, 'otherDelete');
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
  const pm = await permsFor(slug, ['admin']); // কে মুছতে পারবেন: কনফিগারেশন → অনুমতি
  const { inst } = pm;
  await run(slug, async () => {
    need(pm, 'otherDelete');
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

/** এক ফর্ম থেকে শাখা বেছে দায়িত্ব দেওয়া */
export async function assignTeacherForm(slug: string, fd: FormData) {
  await assignTeacher(slug, String(fd.get('sectionId') ?? ''), fd);
}

export async function removeAssignment(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    await db.delete(teacherAssignments).where(and(eq(teacherAssignments.id, id), eq(teacherAssignments.institutionId, inst.id)));
    return 'deleted';
  });
}

/**
 * আলিয়া তালিকার শ্রেণিতে সঠিক বিষয় বসানো — যেসব শ্রেণিতে ভুল করে অন্য শ্রেণির বিষয় কপি হয়েছিল।
 * যে বিষয়ে নম্বর দেওয়া আছে সেটা মোছা হয় না (তথ্য হারাবে বলে); বাকি ভুল বিষয় সরে, তালিকার বিষয় যোগ হয়।
 */
export async function fixPresetSubjects(slug: string, classId: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, async () => {
    const c = await ownClass(inst.id, classId);
    const preset = ALIA_CLASSES.find(([n]) => n === c.name)?.[1];
    if (!preset) throw new UserError('এই নামের শ্রেণি আলিয়া তালিকায় নেই');
    const have = await db.query.subjects.findMany({ where: and(eq(subjects.classId, c.id), eq(subjects.institutionId, inst.id)), orderBy: asc(subjects.sortOrder) });
    const wrong = have.filter((x) => !preset.includes(x.name));
    const used = new Set<string>();
    for (const x of wrong) {
      const [m] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(marks).where(eq(marks.subjectId, x.id));
      let r = 0;
      try {
        [{ n: r }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(resultEntries).where(eq(resultEntries.subjectId, x.id));
      } catch (e) {
        if (!isMissingTable(e)) throw e; // ফলাফল কেন্দ্রের টেবিল না থাকলে সেখানে নম্বরও নেই
      }
      if (m.n > 0 || r > 0) used.add(x.id);
    }
    const names = new Set(have.map((x) => x.name));
    const add = preset.filter((n) => !names.has(n));
    await withTx(async (tx) => {
      for (const x of wrong) if (!used.has(x.id)) await tx.delete(subjects).where(eq(subjects.id, x.id));
      if (add.length) {
        await tx.insert(subjects).values(add.map((n) => ({ institutionId: inst.id, classId: c.id, name: n, sortOrder: preset.indexOf(n) })));
      }
      for (const x of have) if (preset.includes(x.name)) await tx.update(subjects).set({ sortOrder: preset.indexOf(x.name) }).where(eq(subjects.id, x.id));
    });
    return used.size ? 'fixed_kept' : 'fixed';
  });
}
