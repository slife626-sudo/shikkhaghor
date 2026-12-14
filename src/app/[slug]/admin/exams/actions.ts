'use server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { exams, institutions, marks, sections, students, subjects } from '@/db/schema';
import { getConfig, suggestExamName } from '@/lib/config';
import { isMissingTable } from '@/lib/db-ready';
import { instBase } from '@/lib/paths';
import { canMark, markPermissions } from '@/lib/permissions';
import { enableAdvanced, isAdvanced } from '@/lib/result-center';
import { need, permsFor } from '@/lib/perms-server';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { assertOpenYear } from '@/lib/years';
import { errorText, UserError } from '@/lib/users';

const list = (slug: string) => `${instBase(slug)}/admin/exams`;

async function run(slug: string, back: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + (back.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}

async function ownExam(instId: string, id: string) {
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, instId)) });
  if (!ex) throw new UserError('পরীক্ষা পাওয়া যায়নি');
  return ex;
}

export async function createExam(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, list(slug), async () => {
    const p = z.object({ name: z.string().trim().max(80).default(''), startDate: z.string().optional(), type: z.string().default('') }).parse(Object.fromEntries(fd));
    const year = await getCurrentYear(inst.id);
    if (!year) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
    const cfg = getConfig(inst.site, inst.type);
    const type = cfg.examTypes.find((t) => t.key === p.type);
    // ধরন বাছাই না করলে নাম লাগবেই (আগের মতো)
    if (!type && p.name.length < 2) throw new UserError('পরীক্ষার ধরন বাছাই করুন বা নাম দিন');
    let name = p.name;
    if (type) {
      const mine = await db.select({ id: exams.id }).from(exams).where(and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)));
      const same = mine.filter((e) => inst.site.examTypeOf?.[e.id] === type.key).length;
      name = suggestExamName(type, p.name, same);
    }
    const [ex] = await db.insert(exams).values({ institutionId: inst.id, yearId: year.id, name, startDate: p.startDate || null }).returning({ id: exams.id });
    if (type) await setTypeOf(inst.id, ex.id, type.key);
    // এই ধরনে ফলাফল কেন্দ্র চালু থাকার কথা হলে এখনই চালু (টেবিল না থাকলে চুপচাপ সহজ পদ্ধতিতে থাকে)
    if (type?.advanced && cfg.modules.resultCenter) {
      try { await enableAdvanced(inst.id, ex.id, session.uid); return 'saved_rc'; } catch (e) { if (!isMissingTable(e)) throw e; }
    }
    return 'saved';
  });
}

/** পরীক্ষার ধরন রাখা হয় institutions.site.examTypeOf-এ — পরমাণুভাবে, অন্য সেটিংস অক্ষত রেখে */
async function setTypeOf(institutionId: string, examId: string, key: string) {
  await db.update(institutions).set({
    site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{examTypeOf}', coalesce(${institutions.site}->'examTypeOf', '{}'::jsonb) || jsonb_build_object(${examId}::text, ${key}::text))`,
  }).where(eq(institutions.id, institutionId));
}

/** পুরোনো পরীক্ষার ধরন বসানো / বদলানো */
export async function setExamType(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, list(slug), async () => {
    await ownExam(inst.id, id);
    const key = String(fd.get('type') ?? '');
    if (!getConfig(inst.site, inst.type).examTypes.some((t) => t.key === key)) throw new UserError('ধরন বাছাই করুন');
    await setTypeOf(inst.id, id, key);
    return 'saved';
  });
}

export async function togglePublish(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  let to = '';
  await run(slug, list(slug), async () => {
    const ex = await ownExam(inst.id, id);
    if (await isAdvanced(ex.id)) throw new UserError('এই পরীক্ষা ফলাফল কেন্দ্রে চলছে — সেখান থেকে অনুমোদন ও প্রকাশ করুন');
    await db.update(exams).set({ published: !ex.published }).where(eq(exams.id, ex.id));
    to = ex.published ? 'unpub' : 'pub';
    return to;
  });
}

export async function deleteExam(slug: string, id: string) {
  const pm = await permsFor(slug, ['admin']); // কে মুছতে পারবেন: কনফিগারেশন → অনুমতি
  const { inst } = pm;
  await run(slug, list(slug), async () => {
    need(pm, 'otherDelete');
    const ex = await ownExam(inst.id, id);
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(marks).where(eq(marks.examId, ex.id));
    if (n) throw new UserError('এই পরীক্ষায় নম্বর দেওয়া আছে, তাই মোছা যাবে না');
    await db.delete(exams).where(eq(exams.id, ex.id));
    return 'saved';
  });
}

/** এক শাখার এক বিষয়ের নম্বর — ঘর ফাঁকা রাখলে আগের নম্বর মুছে যায় */
export async function saveMarks(slug: string, examId: string, sectionId: string, subjectId: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const back = `${list(slug)}/${examId}/marks?s=${sectionId}&sub=${subjectId}`;
  await run(slug, back, async () => {
    const ex = await ownExam(ctx.inst.id, examId);
    if (ex.published) throw new UserError('ফলাফল প্রকাশিত — নম্বর বদলাতে আগে অ্যাডমিন প্রকাশ বাতিল করবেন');
    await assertOpenYear(ctx.inst.id, ex.yearId);
    if (await isAdvanced(ex.id)) throw new UserError('এই পরীক্ষা ফলাফল কেন্দ্রে চলছে — নম্বর দিন "ফলাফল কেন্দ্র" থেকে');
    const [sec, sub] = await Promise.all([
      db.query.sections.findFirst({ where: and(eq(sections.id, sectionId), eq(sections.institutionId, ctx.inst.id)) }),
      db.query.subjects.findFirst({ where: and(eq(subjects.id, subjectId), eq(subjects.institutionId, ctx.inst.id)) }),
    ]);
    if (!sec || !sub || sub.classId !== sec.classId) throw new UserError('শাখা বা বিষয় পাওয়া যায়নি');
    if (!canMark(await markPermissions(ctx), sec.id, sub.id)) throw new UserError('এই বিষয়ে নম্বর দেওয়ার অনুমতি নেই');

    const stu = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.sectionId, sec.id), eq(students.status, 'active')));
    const upserts: { studentId: string; marks: number }[] = [];
    const clear: string[] = [];
    for (const s of stu) {
      const raw = String(fd.get(`m_${s.id}`) ?? '').trim().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
      if (raw === '') { clear.push(s.id); continue; }
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > sub.fullMarks || !Number.isInteger(v)) {
        throw new UserError(`নম্বর ০ থেকে ${sub.fullMarks}-এর মধ্যে পূর্ণসংখ্যা হতে হবে`);
      }
      upserts.push({ studentId: s.id, marks: v });
    }
    if (upserts.length) {
      await db.insert(marks)
        .values(upserts.map((u) => ({ ...u, institutionId: ctx.inst.id, examId: ex.id, subjectId: sub.id, enteredBy: ctx.session.uid })))
        .onConflictDoUpdate({ target: [marks.examId, marks.studentId, marks.subjectId], set: { marks: sql`excluded.marks`, enteredBy: sql`excluded.entered_by` } });
    }
    if (clear.length) {
      await db.delete(marks).where(and(eq(marks.examId, ex.id), eq(marks.subjectId, sub.id), inArray(marks.studentId, clear)));
    }
    return String(upserts.length);
  });
}
