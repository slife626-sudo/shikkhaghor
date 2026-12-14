'use server';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { exams, sections, students, subjects } from '@/db/schema';
import {
  resultCombos, resultEntries, resultOptionalChoices, resultRecords, resultReviews, resultSettings, resultSubjectRules,
  resultSubmissions, type SubjectComponent, type SubjectKind, type WorkflowStatus,
} from '@/db/schema-results';
import { instBase } from '@/lib/paths';
import { canMark, markPermissions } from '@/lib/permissions';
import {
  assertEditable, assertExamOpen, audit, COMPONENT_SLOTS, enableAdvanced, loadSubjects, ownExam, recomputeClass, recomputeExam,
  requireSettings, STATUS_LABEL,
} from '@/lib/result-center';
import { asciiDigits, componentsOf, parsePasted, parseScale, round2, SCALE_PRESETS, type EngineSubject } from '@/lib/result-engine';
import { getCurrentYear, requireMember, type Ctx } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const rc = (slug: string) => `${instBase(slug)}/admin/result-center`;

async function run(slug: string, back: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + (back.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + encodeURIComponent(ok)));
}

const num = (v: FormDataEntryValue | null) => {
  const s = asciiDigits(String(v ?? '')).trim();
  return s === '' ? null : Number(s);
};

/* ---------------- চালু করা ও নিয়ম ---------------- */
export async function enableExam(slug: string, examId: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}`, async () => {
    await assertExamOpen(inst.id, examId);
    const n = await enableAdvanced(inst.id, examId, session.uid);
    return `চালু হয়েছে — আগের ${n}টি নম্বর আনা হয়েছে`;
  });
}

export async function saveSettings(slug: string, examId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}/settings`, async () => {
    await assertExamOpen(inst.id, examId);
    const s = await requireSettings(inst.id, examId);
    const reviewUntil = String(fd.get('reviewUntil') ?? '').trim() || null;
    if (reviewUntil && !/^\d{4}-\d{2}-\d{2}$/.test(reviewUntil)) throw new UserError('তারিখ সঠিক নয়');
    if (s.status === 'approved' || s.status === 'published') {
      await db.update(resultSettings).set({ reviewUntil, updatedAt: new Date() }).where(eq(resultSettings.examId, examId));
      await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'settings', detail: { reviewUntil } });
      return 'শুধু পুনঃনিরীক্ষণের তারিখ সেভ হয়েছে (অনুমোদনের পর অন্য নিয়ম বদলানো যায় না)';
    }
    const preset = String(fd.get('preset') ?? '');
    let scale = SCALE_PRESETS[preset]?.scale;
    if (!scale) {
      try { scale = parseScale(String(fd.get('scale') ?? '')); } catch (e) { throw new UserError((e as Error).message); }
    }
    const p = z.object({
      passPct: z.coerce.number().int().min(1, 'পাস নম্বর ১–১০০%').max(100, 'পাস নম্বর ১–১০০%'),
      optionalBonus: z.coerce.number().min(0).max(5, '৪র্থ বিষয়ের বাদ ০–৫'),
      graceMax: z.coerce.number().int().min(0).max(20, 'গ্রেস সর্বোচ্চ ২০'),
      graceSubjects: z.coerce.number().int().min(0).max(10, 'গ্রেসের বিষয় সর্বোচ্চ ১০'),
    }).parse({
      passPct: asciiDigits(String(fd.get('passPct') ?? '33')), optionalBonus: asciiDigits(String(fd.get('optionalBonus') ?? '2')),
      graceMax: asciiDigits(String(fd.get('graceMax') ?? '0')), graceSubjects: asciiDigits(String(fd.get('graceSubjects') ?? '0')),
    });
    const next = { ...p, scale, componentPass: fd.get('componentPass') === 'on', reviewUntil, updatedAt: new Date() };
    await db.update(resultSettings).set(next).where(eq(resultSettings.examId, examId));
    await audit({
      institutionId: inst.id, examId, userId: session.uid, action: 'settings',
      detail: { before: { scale: s.scale, passPct: s.passPct, componentPass: s.componentPass, optionalBonus: s.optionalBonus, graceMax: s.graceMax, graceSubjects: s.graceSubjects }, after: { ...p, scale, componentPass: next.componentPass } },
    });
    await recomputeExam(inst.id, examId);
    return 'নিয়ম সেভ হয়েছে, সব ফল নতুন করে হিসাব হয়েছে';
  });
}

export async function saveSubjectRules(slug: string, examId: string, classId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}/settings?c=${classId}`, async () => {
    await assertExamOpen(inst.id, examId);
    const s = await requireSettings(inst.id, examId);
    if (s.status === 'approved' || s.status === 'published') throw new UserError('অনুমোদনের পর বিষয়ের নিয়ম বদলানো যায় না');
    const subs = await db.query.subjects.findMany({ where: and(eq(subjects.classId, classId), eq(subjects.institutionId, inst.id)) });
    if (!subs.length) throw new UserError('এই শ্রেণিতে কোনো বিষয় নেই');
    const rows = subs.map((sub) => {
      const kind = String(fd.get(`k_${sub.id}`) ?? 'compulsory') as SubjectKind;
      if (!['compulsory', 'optional', 'non_gpa'].includes(kind)) throw new UserError('বিষয়ের ধরন সঠিক নয়');
      const components: SubjectComponent[] = [];
      for (const slot of COMPONENT_SLOTS) {
        const full = num(fd.get(`cf_${sub.id}_${slot.key}`));
        const pass = num(fd.get(`cp_${sub.id}_${slot.key}`)) ?? 0;
        if (full == null || full === 0) continue;
        if (!Number.isInteger(full) || full < 0 || full > 1000) throw new UserError(`${sub.name}: অংশের পূর্ণমান সঠিক নয়`);
        if (!Number.isFinite(pass) || pass < 0 || pass > full) throw new UserError(`${sub.name}: অংশের পাস নম্বর পূর্ণমানের বেশি হতে পারে না`);
        components.push({ key: slot.key, label: slot.label, full, pass });
      }
      const fullIn = num(fd.get(`f_${sub.id}`)) ?? sub.fullMarks;
      const fullMarks = components.length ? components.reduce((a, c) => a + c.full, 0) : fullIn;
      if (!Number.isInteger(fullMarks) || fullMarks <= 0 || fullMarks > 1000) throw new UserError(`${sub.name}: পূর্ণমান সঠিক নয়`);
      const passMarks = num(fd.get(`p_${sub.id}`));
      if (passMarks != null && (!Number.isInteger(passMarks) || passMarks < 0 || passMarks > fullMarks)) {
        throw new UserError(`${sub.name}: পাস নম্বর ০ থেকে পূর্ণমানের মধ্যে পূর্ণসংখ্যা হবে`);
      }
      return { examId, subjectId: sub.id, institutionId: inst.id, kind, fullMarks, passMarks, components };
    });
    await db.insert(resultSubjectRules).values(rows).onConflictDoUpdate({
      target: [resultSubjectRules.examId, resultSubjectRules.subjectId],
      set: { kind: sql`excluded.kind`, fullMarks: sql`excluded.full_marks`, passMarks: sql`excluded.pass_marks`, components: sql`excluded.components` },
    });
    await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'subject-rules', detail: { classId, rows: rows.map(({ subjectId, kind, fullMarks, passMarks, components }) => ({ subjectId, kind, fullMarks, passMarks, components })) } });
    await recomputeClass(inst.id, examId, classId);
    return 'বিষয়ের নিয়ম সেভ হয়েছে';
  });
}

export async function saveChoices(slug: string, examId: string, classId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}/optional?c=${classId}`, async () => {
    await assertExamOpen(inst.id, examId);
    await requireSettings(inst.id, examId);
    const subs = await loadSubjects(inst.id, examId, classId);
    const optIds = new Set(subs.filter((s) => s.kind === 'optional').map((s) => s.subjectId));
    const stu = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.institutionId, inst.id), eq(students.classId, classId), eq(students.status, 'active')));
    const put: { studentId: string; subjectId: string }[] = [];
    const clear: string[] = [];
    for (const s of stu) {
      const v = String(fd.get(`o_${s.id}`) ?? '');
      if (!v) clear.push(s.id);
      else if (optIds.has(v)) put.push({ studentId: s.id, subjectId: v });
      else throw new UserError('শুধু "ঐচ্ছিক" ধরনের বিষয় ৪র্থ বিষয় হতে পারে');
    }
    if (put.length) {
      await db.insert(resultOptionalChoices).values(put.map((p) => ({ ...p, institutionId: inst.id })))
        .onConflictDoUpdate({ target: resultOptionalChoices.studentId, set: { subjectId: sql`excluded.subject_id` } });
    }
    if (clear.length) await db.delete(resultOptionalChoices).where(inArray(resultOptionalChoices.studentId, clear));
    await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'optional-choices', detail: { classId, set: put.length, cleared: clear.length } });
    // ৪র্থ বিষয় শিক্ষার্থীর নিজস্ব — অনুমোদনের আগের সব পরীক্ষার ফল নতুন করে
    const open = await db.select({ examId: resultSettings.examId }).from(resultSettings)
      .where(and(eq(resultSettings.institutionId, inst.id), inArray(resultSettings.status, ['entry', 'review'])));
    for (const o of open) await recomputeClass(inst.id, o.examId, classId);
    return `${put.length} জনের ৪র্থ বিষয় সেভ হয়েছে`;
  });
}

/* ---------------- অনুমোদনের ধাপ ---------------- */
const MOVES: Record<WorkflowStatus, WorkflowStatus[]> = {
  entry: ['review'], review: ['entry', 'approved'], approved: ['entry', 'published'], published: ['approved'],
};

export async function changeStatus(slug: string, examId: string, to: WorkflowStatus, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}`, async () => {
    const ex = await ownExam(inst.id, examId);
    const s = await requireSettings(inst.id, examId);
    if (!MOVES[s.status].includes(to)) throw new UserError(`"${STATUS_LABEL[s.status]}" থেকে "${STATUS_LABEL[to]}" করা যায় না`);
    const back = STATUS_ORDERED.indexOf(to) < STATUS_ORDERED.indexOf(s.status);
    const reason = String(fd.get('reason') ?? '').trim();
    if (back && reason.length < 3) throw new UserError('পেছনে ফেরানোর কারণ লিখুন');

    if (to === 'review') await recomputeExam(inst.id, examId);
    if (to === 'approved') {
      const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(resultRecords)
        .where(and(eq(resultRecords.examId, examId), eq(resultRecords.status, 'incomplete')));
      if (n && fd.get('force') !== '1') throw new UserError(`${n} জনের নম্বর অসম্পূর্ণ — তবুও অনুমোদন করতে "অসম্পূর্ণ থাকলেও" টিক দিন`);
    }
    await db.update(resultSettings).set({ status: to, updatedAt: new Date() }).where(eq(resultSettings.examId, examId));
    if (to === 'published' || s.status === 'published') {
      await db.update(exams).set({ published: to === 'published' }).where(eq(exams.id, ex.id));
    }
    await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'status', note: reason || null, detail: { from: s.status, to } });
    return to === 'published' ? 'ফলাফল প্রকাশিত হয়েছে' : `অবস্থা: ${STATUS_LABEL[to]}`;
  });
}
const STATUS_ORDERED: WorkflowStatus[] = ['entry', 'review', 'approved', 'published'];

export async function recomputeAll(slug: string, examId: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}`, async () => {
    const s = await requireSettings(inst.id, examId);
    if (s.status === 'published') throw new UserError('প্রকাশিত ফল নতুন করে হিসাব করতে আগে প্রকাশ বাতিল করুন');
    const n = await recomputeExam(inst.id, examId);
    await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'recompute' });
    return `${n}টি শ্রেণির ফল নতুন করে হিসাব হয়েছে`;
  });
}

export async function reopenSubmission(slug: string, examId: string, sectionId: string, subjectId: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}`, async () => {
    await requireSettings(inst.id, examId);
    await db.delete(resultSubmissions).where(and(
      eq(resultSubmissions.examId, examId), eq(resultSubmissions.sectionId, sectionId),
      eq(resultSubmissions.subjectId, subjectId), eq(resultSubmissions.institutionId, inst.id),
    ));
    await audit({ institutionId: inst.id, examId, userId: session.uid, action: 'reopen', detail: { sectionId, subjectId } });
    return 'শিক্ষকের জন্য আবার খুলে দেওয়া হয়েছে';
  });
}

/* ---------------- নম্বর এন্ট্রি ---------------- */
type Val = number | 'AB' | null;

async function entryContext(ctx: Ctx, examId: string, sectionId: string, subjectId: string) {
  const ex = await ownExam(ctx.inst.id, examId);
  const [sec, sub] = await Promise.all([
    db.query.sections.findFirst({ where: and(eq(sections.id, sectionId), eq(sections.institutionId, ctx.inst.id)) }),
    db.query.subjects.findFirst({ where: and(eq(subjects.id, subjectId), eq(subjects.institutionId, ctx.inst.id)) }),
  ]);
  if (!sec || !sub || sub.classId !== sec.classId) throw new UserError('শাখা বা বিষয় পাওয়া যায়নি');
  if (!canMark(await markPermissions(ctx), sec.id, sub.id)) throw new UserError('এই বিষয়ে নম্বর দেওয়ার অনুমতি নেই');
  await assertEditable(ctx, ex.id, sec.id, sub.id);
  const rule = (await loadSubjects(ctx.inst.id, ex.id, sec.classId)).find((x) => x.subjectId === sub.id)!;
  const stu = await db.select({ id: students.id, roll: students.roll }).from(students)
    .where(and(eq(students.sectionId, sec.id), eq(students.status, 'active'))).orderBy(asc(students.roll));
  return { ex, sec, sub, rule, stu };
}

/**
 * নম্বর লেখা। replace = ফর্ম থেকে (ফাঁকা ঘর মানে মুছে ফেলা); merge = পেস্ট থেকে (ফাঁকা ঘর মানে আগেরটাই থাকবে)।
 * যা বদলেছে শুধু তা অডিটে যায়, তারপর শ্রেণির ফল নতুন করে হিসাব।
 */
async function writeEntries(
  ctx: Ctx, examId: string, classId: string, rule: EngineSubject,
  stu: { id: string; roll: number }[], values: Map<string, Map<string, Val | undefined>>, mode: 'replace' | 'merge', action: string, note?: string,
) {
  const comps = componentsOf(rule);
  const ids = stu.map((s) => s.id);
  const old = ids.length ? await db.select().from(resultEntries).where(and(
    eq(resultEntries.examId, examId), eq(resultEntries.subjectId, rule.subjectId), inArray(resultEntries.studentId, ids),
  )) : [];
  const om = new Map(old.map((o) => [`${o.studentId}|${o.component}`, o]));
  const roll = new Map(stu.map((s) => [s.id, s.roll]));
  const put: { studentId: string; component: string; marks: number | null; absent: boolean }[] = [];
  const del: { studentId: string; component: string }[] = [];
  const changes: { roll: number; part: string; from: string; to: string }[] = [];
  const show = (m: number | null | undefined, ab?: boolean) => (ab ? 'AB' : m == null ? '' : String(m));

  for (const s of stu) {
    const row = values.get(s.id);
    for (const c of comps) {
      const v = row?.get(c.key);
      if (v === undefined || (v === null && mode === 'merge')) continue;
      if (typeof v === 'number') {
        if (!Number.isFinite(v) || v < 0 || v > c.full) throw new UserError(`রোল ${s.roll}: ${c.label} — নম্বর ০ থেকে ${c.full}-এর মধ্যে হবে`);
        if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) throw new UserError(`রোল ${s.roll}: দশমিকের পর সর্বোচ্চ দুই ঘর`);
      }
      const prev = om.get(`${s.id}|${c.key}`);
      const nextMarks = typeof v === 'number' ? round2(v) : null;
      const nextAbsent = v === 'AB';
      if (v === null) {
        if (prev) { del.push({ studentId: s.id, component: c.key }); changes.push({ roll: roll.get(s.id)!, part: c.key, from: show(prev.marks, prev.absent), to: '' }); }
        continue;
      }
      if (prev && prev.marks === nextMarks && prev.absent === nextAbsent) continue;
      put.push({ studentId: s.id, component: c.key, marks: nextMarks, absent: nextAbsent });
      changes.push({ roll: roll.get(s.id)!, part: c.key, from: show(prev?.marks, prev?.absent), to: show(nextMarks, nextAbsent) });
    }
  }
  if (put.length) {
    await db.insert(resultEntries)
      .values(put.map((p) => ({ ...p, institutionId: ctx.inst.id, examId, subjectId: rule.subjectId, enteredBy: ctx.session.uid, updatedAt: new Date() })))
      .onConflictDoUpdate({
        target: [resultEntries.examId, resultEntries.studentId, resultEntries.subjectId, resultEntries.component],
        set: { marks: sql`excluded.marks`, absent: sql`excluded.absent`, enteredBy: sql`excluded.entered_by`, updatedAt: sql`excluded.updated_at` },
      });
  }
  for (const d of del) {
    await db.delete(resultEntries).where(and(
      eq(resultEntries.examId, examId), eq(resultEntries.subjectId, rule.subjectId),
      eq(resultEntries.studentId, d.studentId), eq(resultEntries.component, d.component),
    ));
  }
  if (changes.length) {
    await audit({
      institutionId: ctx.inst.id, examId, userId: ctx.session.uid, action, note: note ?? null,
      detail: { subjectId: rule.subjectId, subject: rule.name, count: changes.length, changes: changes.slice(0, 300) },
    });
    await recomputeClass(ctx.inst.id, examId, classId, rule.subjectId);
  }
  return changes.length;
}

function readCell(raw: FormDataEntryValue | null): Val {
  const s = asciiDigits(String(raw ?? '')).trim();
  if (s === '') return null;
  if (/^(ab|a|অ)$/i.test(s)) return 'AB';
  const v = Number(s);
  if (!Number.isFinite(v)) throw new UserError(`"${s}" নম্বর নয়`);
  return v;
}

export async function saveEntries(slug: string, examId: string, sectionId: string, subjectId: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  await run(slug, `${rc(slug)}/${examId}/entry?s=${sectionId}&sub=${subjectId}`, async () => {
    const { sec, rule, stu } = await entryContext(ctx, examId, sectionId, subjectId);
    const comps = componentsOf(rule);
    const values = new Map(stu.map((s) => [s.id, new Map(comps.map((c) => [c.key, readCell(fd.get(`v_${s.id}_${c.key}`))]))]));
    const n = await writeEntries(ctx, examId, sec.classId, rule, stu, values, 'replace', ctx.role === 'admin' ? 'marks-admin' : 'marks');
    if (fd.get('intent') === 'submit') {
      const missing = stu.filter((s) => comps.some((c) => values.get(s.id)?.get(c.key) == null));
      if (missing.length) throw new UserError(`নম্বর সেভ হয়েছে, কিন্তু জমা হয়নি — রোল ${missing.slice(0, 8).map((m) => m.roll).join(', ')}-এর নম্বর বাকি`);
      await db.insert(resultSubmissions).values({ examId, sectionId, subjectId, institutionId: ctx.inst.id, submittedBy: ctx.session.uid }).onConflictDoNothing();
      await audit({ institutionId: ctx.inst.id, examId, userId: ctx.session.uid, action: 'submit', detail: { sectionId, subjectId, subject: rule.name } });
      return 'নম্বর জমা হয়েছে';
    }
    return `${n}টি ঘর বদলেছে`;
  });
}

export async function importPasted(slug: string, examId: string, sectionId: string, subjectId: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  await run(slug, `${rc(slug)}/${examId}/entry?s=${sectionId}&sub=${subjectId}`, async () => {
    const { sec, rule, stu } = await entryContext(ctx, examId, sectionId, subjectId);
    const comps = componentsOf(rule);
    const { rows, errors } = parsePasted(String(fd.get('paste') ?? ''), comps.length);
    if (errors.length) throw new UserError(errors.slice(0, 3).join(' · '));
    if (!rows.length) throw new UserError('কোনো লাইন পাওয়া যায়নি');
    const byRoll = new Map(stu.map((s) => [s.roll, s.id]));
    const unknown = rows.filter((r) => !byRoll.has(r.roll)).map((r) => r.roll);
    if (unknown.length) throw new UserError(`এই শাখায় রোল ${unknown.slice(0, 8).join(', ')} নেই`);
    const values = new Map(rows.map((r) => [byRoll.get(r.roll)!, new Map(comps.map((c, i) => [c.key, r.values[i]]))]));
    const n = await writeEntries(ctx, examId, sec.classId, rule, stu, values, 'merge', 'import');
    return `${rows.length} লাইন পড়া হয়েছে, ${n}টি ঘর বদলেছে`;
  });
}

/* ---------------- পুনঃনিরীক্ষণ ---------------- */
export async function resolveReview(slug: string, examId: string, reviewId: string, fd: FormData) {
  const ctx = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/${examId}/reviews`, async () => {
    await assertExamOpen(ctx.inst.id, examId);
    await requireSettings(ctx.inst.id, examId);
    const [rv] = await db.select().from(resultReviews)
      .where(and(eq(resultReviews.id, reviewId), eq(resultReviews.examId, examId), eq(resultReviews.institutionId, ctx.inst.id)));
    if (!rv) throw new UserError('আবেদন পাওয়া যায়নি');
    if (rv.status !== 'pending') throw new UserError('এই আবেদনের নিষ্পত্তি আগেই হয়েছে');
    const decision = String(fd.get('decision') ?? '');
    const response = String(fd.get('response') ?? '').trim().slice(0, 500) || null;
    const st = await db.query.students.findFirst({ where: and(eq(students.id, rv.studentId), eq(students.institutionId, ctx.inst.id)) });
    if (!st) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
    const [rec] = await db.select().from(resultRecords).where(and(eq(resultRecords.examId, examId), eq(resultRecords.studentId, st.id)));
    const oldTotal = rec?.detail.find((d) => d.subjectId === rv.subjectId)?.total ?? null;

    let newTotal = oldTotal;
    let status: 'changed' | 'unchanged' | 'rejected';
    if (decision === 'changed') {
      const rule = (await loadSubjects(ctx.inst.id, examId, st.classId)).find((x) => x.subjectId === rv.subjectId);
      if (!rule) throw new UserError('বিষয় পাওয়া যায়নি');
      const comps = componentsOf(rule);
      const values = new Map([[st.id, new Map(comps.map((c) => [c.key, readCell(fd.get(`c_${c.key}`))]))]]);
      const n = await writeEntries(ctx, examId, st.classId, rule, [{ id: st.id, roll: st.roll }], values, 'merge', 're-evaluation', response ?? undefined);
      if (!n) throw new UserError('কোনো নম্বর বদলায়নি — নম্বর না বদলালে "অপরিবর্তিত" বাছুন');
      const [after] = await db.select().from(resultRecords).where(and(eq(resultRecords.examId, examId), eq(resultRecords.studentId, st.id)));
      newTotal = after?.detail.find((d) => d.subjectId === rv.subjectId)?.total ?? null;
      status = 'changed';
    } else if (decision === 'unchanged' || decision === 'rejected') {
      status = decision;
    } else throw new UserError('সিদ্ধান্ত বাছুন');

    await db.update(resultReviews).set({
      status, response, oldTotal, newTotal, reviewedBy: ctx.session.uid, reviewedAt: new Date(),
    }).where(eq(resultReviews.id, rv.id));
    await audit({ institutionId: ctx.inst.id, examId, userId: ctx.session.uid, action: 'review', note: response, detail: { reviewId: rv.id, status, roll: st.roll, oldTotal, newTotal } });
    return status === 'changed' ? 'নম্বর বদলেছে, ফল নতুন করে হিসাব হয়েছে' : 'নিষ্পত্তি হয়েছে';
  });
}

/* ---------------- সম্মিলিত ফল ---------------- */
export async function createCombo(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/combined`, async () => {
    const year = await getCurrentYear(inst.id);
    if (!year) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
    const name = String(fd.get('name') ?? '').trim();
    if (name.length < 2) throw new UserError('নাম দিন');
    const exs = await db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)), orderBy: asc(exams.createdAt) });
    const adv = new Set((await db.select({ id: resultSettings.examId }).from(resultSettings).where(eq(resultSettings.institutionId, inst.id))).map((x) => x.id));
    const parts = exs.map((e) => ({ examId: e.id, weight: num(fd.get(`w_${e.id}`)) ?? 0 })).filter((p) => p.weight > 0);
    if (parts.length < 2) throw new UserError('অন্তত দুটো পরীক্ষায় ভার (%) দিন');
    if (parts.some((p) => !adv.has(p.examId))) throw new UserError('শুধু ফলাফল কেন্দ্রে চালু পরীক্ষা মেলানো যায়');
    if (parts.some((p) => !Number.isFinite(p.weight) || p.weight > 100)) throw new UserError('ভার ০–১০০ হবে');
    const sum = parts.reduce((a, p) => a + p.weight, 0);
    if (Math.abs(sum - 100) > 0.01) throw new UserError(`ভারের যোগফল ১০০ হতে হবে (এখন ${sum})`);
    const promoteMaxFail = Math.max(0, Math.min(5, Math.trunc(num(fd.get('promoteMaxFail')) ?? 0)));
    const [c] = await db.insert(resultCombos).values({ institutionId: inst.id, yearId: year.id, name, parts, promoteMaxFail }).returning();
    await audit({ institutionId: inst.id, examId: null, userId: session.uid, action: 'combo', detail: { id: c.id, name, parts } });
    return 'তৈরি হয়েছে';
  });
}

export async function deleteCombo(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, `${rc(slug)}/combined`, async () => {
    await db.delete(resultCombos).where(and(eq(resultCombos.id, id), eq(resultCombos.institutionId, inst.id)));
    return 'মোছা হয়েছে';
  });
}
