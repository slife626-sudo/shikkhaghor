import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { db, withTx } from '@/db';
import { exams, institutions, marks, students, subjects } from '@/db/schema';
import {
  resultAudit, resultEntries, resultOptionalChoices, resultRecords, resultSettings, resultSubjectRules, resultSubmissions,
  type WorkflowStatus,
} from '@/db/schema-results';
import { computeClass, SCALE_PRESETS, TOTAL_KEY, type EngineSettings, type EngineSubject } from './result-engine';
import { isMissingTable } from './db-ready';
import { getConfig } from './config';
import type { Ctx } from './tenant';
import { UserError } from './users';
import { assertOpenYear } from './years';

export const STATUS_LABEL: Record<WorkflowStatus, string> = {
  entry: 'নম্বর এন্ট্রি চলছে',
  review: 'যাচাই চলছে',
  approved: 'অনুমোদিত',
  published: 'প্রকাশিত',
};
export const STATUS_ORDER: WorkflowStatus[] = ['entry', 'review', 'approved', 'published'];

export const KIND_LABEL = { compulsory: 'আবশ্যিক', optional: 'ঐচ্ছিক (৪র্থ)', non_gpa: 'GPA-বহির্ভূত' } as const;

/** কম্পোনেন্টের নির্দিষ্ট চাবি — নম্বর এন্ট্রি আর Excel টেমপ্লেট এগুলো দিয়েই মেলে */
export const COMPONENT_SLOTS = [
  { key: 'cq', label: 'সৃজনশীল (CQ)' },
  { key: 'mcq', label: 'বহুনির্বাচনি (MCQ)' },
  { key: 'prac', label: 'ব্যবহারিক' },
] as const;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newVerifyCode() {
  return Array.from(randomBytes(10), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export async function ownExam(institutionId: string, examId: string) {
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, institutionId)) });
  if (!ex) throw new UserError('পরীক্ষা পাওয়া যায়নি');
  return ex;
}

export async function getSettings(institutionId: string, examId: string) {
  const [s] = await db.select().from(resultSettings)
    .where(and(eq(resultSettings.examId, examId), eq(resultSettings.institutionId, institutionId)));
  return s;
}

export async function requireSettings(institutionId: string, examId: string) {
  const s = await getSettings(institutionId, examId);
  if (!s) throw new UserError('এই পরীক্ষায় ফলাফল কেন্দ্র চালু করা হয়নি');
  return s;
}

/** পুরোনো পাতাগুলোর জন্য: এই পরীক্ষা কি ফলাফল কেন্দ্রে চলছে? */
export async function isAdvanced(examId: string) {
  try {
    const [s] = await db.select({ id: resultSettings.examId }).from(resultSettings).where(eq(resultSettings.examId, examId));
    return Boolean(s);
  } catch (e) {
    if (isMissingTable(e)) return false; // neon-update-4.sql চালানো না হলেও পুরোনো পাতা চলবে
    throw e;
  }
}

export const engineSettings = (s: typeof resultSettings.$inferSelect): EngineSettings => ({
  scale: s.scale, passPct: s.passPct, componentPass: s.componentPass, optionalBonus: s.optionalBonus,
  graceMax: s.graceMax, graceSubjects: s.graceSubjects,
});

export async function audit(o: {
  institutionId: string; examId: string | null; userId: string | null; action: string; note?: string | null; detail?: Record<string, unknown>;
}) {
  await db.insert(resultAudit).values({
    institutionId: o.institutionId, examId: o.examId, userId: o.userId, action: o.action, note: o.note ?? null, detail: o.detail ?? {},
  });
}

/** একটা শ্রেণির বিষয় + এই পরীক্ষার নিয়ম (নিয়ম না থাকলে: আবশ্যিক, বিষয়ের নিজের পূর্ণমান) */
export async function loadSubjects(institutionId: string, examId: string, classId: string): Promise<EngineSubject[]> {
  const [subs, rules] = await Promise.all([
    db.query.subjects.findMany({
      where: and(eq(subjects.classId, classId), eq(subjects.institutionId, institutionId)), orderBy: asc(subjects.sortOrder),
    }),
    db.select().from(resultSubjectRules).where(eq(resultSubjectRules.examId, examId)),
  ]);
  const rm = new Map(rules.map((r) => [r.subjectId, r]));
  return subs.map((s) => {
    const r = rm.get(s.id);
    return {
      subjectId: s.id, name: s.name, kind: r?.kind ?? 'compulsory', full: r?.fullMarks ?? s.fullMarks,
      pass: r?.passMarks ?? null, components: r?.components ?? [],
    };
  });
}

/** শ্রেণির সক্রিয় শিক্ষার্থী (পুরোনো ফলাফল পাতার মতোই) */
async function classStudents(institutionId: string, classId: string) {
  return db.select({ id: students.id, roll: students.roll, sectionId: students.sectionId }).from(students)
    .where(and(eq(students.institutionId, institutionId), eq(students.classId, classId), eq(students.status, 'active')))
    .orderBy(asc(students.roll));
}

/**
 * একটা শ্রেণির ফল নতুন করে হিসাব করে result_records-এ লেখা।
 * mirrorSubjectId দিলে সেই বিষয়ের মোট নম্বর পুরোনো marks টেবিলেও লেখা হয় (অগ্রগতির হিসাব ঠিক রাখতে)।
 */
export async function recomputeClass(institutionId: string, examId: string, classId: string, mirrorSubjectId?: string) {
  // বন্ধ বছরের পরীক্ষা আবার হিসাব হলে এখনকার শ্রেণির শিক্ষার্থী ঢুকে পুরোনো ফল মুছে যেত — তাই আটকানো
  await assertExamOpen(institutionId, examId);
  const settings = await requireSettings(institutionId, examId);
  const [subs, stu] = await Promise.all([loadSubjects(institutionId, examId, classId), classStudents(institutionId, classId)]);
  const ids = stu.map((s) => s.id);
  const [entries, choices, existing] = ids.length
    ? await Promise.all([
      db.select().from(resultEntries).where(and(eq(resultEntries.examId, examId), inArray(resultEntries.studentId, ids))),
      db.select().from(resultOptionalChoices).where(inArray(resultOptionalChoices.studentId, ids)),
      db.select({ s: resultRecords.studentId, c: resultRecords.verifyCode }).from(resultRecords)
        .where(and(eq(resultRecords.examId, examId), inArray(resultRecords.studentId, ids))),
    ])
    : [[], [], []];
  const byStudent = new Map<string, typeof entries>();
  entries.forEach((e) => byStudent.set(e.studentId, [...(byStudent.get(e.studentId) ?? []), e]));
  const choice = new Map(choices.map((c) => [c.studentId, c.subjectId]));
  const codes = new Map(existing.map((x) => [x.s, x.c]));

  const results = computeClass(subs, engineSettings(settings), stu.map((s) => ({
    id: s.id, roll: s.roll, sectionId: s.sectionId, fourthChoice: choice.get(s.id) ?? null,
    entries: (byStudent.get(s.id) ?? []).map((e) => ({ subjectId: e.subjectId, component: e.component, marks: e.marks, absent: e.absent })),
  })));

  const rows = results.map((r) => ({
    examId, studentId: r.studentId, institutionId, classId, sectionId: r.sectionId,
    total: r.total, fullTotal: r.fullTotal, gpa: r.gpa, gpaPlain: r.gpaPlain, letter: r.letter, status: r.status,
    failedCount: r.failedCount, graceUsed: r.graceUsed, meritClass: r.meritClass, meritSection: r.meritSection,
    detail: r.detail, verifyCode: codes.get(r.studentId) ?? newVerifyCode(), computedAt: new Date(),
  }));

  await withTx(async (tx) => {
    for (let i = 0; i < rows.length; i += 200) {
      await tx.insert(resultRecords).values(rows.slice(i, i + 200)).onConflictDoUpdate({
        target: [resultRecords.examId, resultRecords.studentId],
        set: {
          classId: sql`excluded.class_id`, sectionId: sql`excluded.section_id`, total: sql`excluded.total`,
          fullTotal: sql`excluded.full_total`, gpa: sql`excluded.gpa`, gpaPlain: sql`excluded.gpa_plain`,
          letter: sql`excluded.letter`, status: sql`excluded.status`, failedCount: sql`excluded.failed_count`,
          graceUsed: sql`excluded.grace_used`, meritClass: sql`excluded.merit_class`, meritSection: sql`excluded.merit_section`,
          detail: sql`excluded.detail`, computedAt: sql`excluded.computed_at`,
        },
      });
    }
    // শ্রেণি ছেড়ে গেছে বা নিষ্ক্রিয় হয়েছে — তাদের পুরোনো রেকর্ড সরাও
    await tx.delete(resultRecords).where(and(
      eq(resultRecords.examId, examId), eq(resultRecords.classId, classId),
      ids.length ? notInArray(resultRecords.studentId, ids) : undefined,
    ));
    await tx.update(resultSettings).set({ computedAt: new Date() }).where(eq(resultSettings.examId, examId));

    if (mirrorSubjectId) {
      const put: { studentId: string; marks: number }[] = [];
      const clear: string[] = [];
      for (const r of results) {
        const d = r.detail.find((x) => x.subjectId === mirrorSubjectId);
        if (!d) continue;
        if (d.total == null) clear.push(r.studentId);
        else put.push({ studentId: r.studentId, marks: Math.round(d.total - d.grace) });
      }
      if (put.length) {
        await tx.insert(marks)
          .values(put.map((p) => ({ ...p, institutionId, examId, subjectId: mirrorSubjectId })))
          .onConflictDoUpdate({ target: [marks.examId, marks.studentId, marks.subjectId], set: { marks: sql`excluded.marks` } });
      }
      if (clear.length) {
        await tx.delete(marks).where(and(eq(marks.examId, examId), eq(marks.subjectId, mirrorSubjectId), inArray(marks.studentId, clear)));
      }
    }
  });
  return results;
}

/** পরীক্ষার সব শ্রেণির ফল নতুন করে */
export async function recomputeExam(institutionId: string, examId: string) {
  const cls = await db.selectDistinct({ classId: students.classId }).from(students)
    .where(and(eq(students.institutionId, institutionId), eq(students.status, 'active')));
  for (const c of cls) await recomputeClass(institutionId, examId, c.classId);
  return cls.length;
}

/**
 * ফলাফল কেন্দ্র চালু: নিয়মের সারি তৈরি, আগে দেওয়া নম্বর নতুন টেবিলে কপি, তারপর হিসাব।
 * আগের marks টেবিল যেমন ছিল তেমনই থাকে।
 */
export async function enableAdvanced(institutionId: string, examId: string, userId: string) {
  const ex = await ownExam(institutionId, examId);
  if (await getSettings(institutionId, examId)) throw new UserError('ফলাফল কেন্দ্র আগেই চালু আছে');
  // অ্যাডমিন → কনফিগারেশন → ফলাফলের ডিফল্ট নিয়ম (কিছু সেভ না থাকলে আগের মতোই GPA ৫ স্কেল, পাস ৩৩%)
  const io = await db.query.institutions.findFirst({ where: eq(institutions.id, institutionId), columns: { site: true, type: true } });
  const d = getConfig(io?.site, io?.type).result;
  await db.insert(resultSettings).values({
    examId, institutionId, scale: (SCALE_PRESETS[d.preset] ?? SCALE_PRESETS.bd5).scale, status: ex.published ? 'published' : 'entry',
    passPct: d.passPct, componentPass: d.componentPass, optionalBonus: d.optionalBonus, graceMax: d.graceMax, graceSubjects: d.graceSubjects,
  }).onConflictDoNothing();
  const old = await db.select().from(marks).where(and(eq(marks.examId, examId), eq(marks.institutionId, institutionId)));
  for (let i = 0; i < old.length; i += 500) {
    await db.insert(resultEntries).values(old.slice(i, i + 500).map((m) => ({
      institutionId, examId, studentId: m.studentId, subjectId: m.subjectId, component: TOTAL_KEY, marks: m.marks, enteredBy: m.enteredBy,
    }))).onConflictDoNothing();
  }
  await recomputeExam(institutionId, examId);
  await audit({ institutionId, examId, userId, action: 'enable', detail: { imported: old.length } });
  return old.length;
}

/**
 * নম্বর বদলানোর অনুমতি:
 *  এন্ট্রি চলছে — অ্যাডমিন সব; শিক্ষক নিজের বিষয়, যতক্ষণ "জমা" দেননি
 *  যাচাই চলছে — শুধু অ্যাডমিন (সংশোধন অডিটে থাকে)
 *  অনুমোদিত/প্রকাশিত — কেউ নয় (প্রকাশের পর শুধু পুনঃনিরীক্ষণের মাধ্যমে)
 */
/** বন্ধ (উন্নীতকরণ হয়ে যাওয়া) শিক্ষাবর্ষের পরীক্ষায় নম্বর, নিয়ম বা হিসাব বদলানো যায় না */
export async function assertExamOpen(institutionId: string, examId: string) {
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, institutionId)), columns: { yearId: true } });
  if (ex) await assertOpenYear(institutionId, ex.yearId);
}

export async function assertEditable(ctx: Ctx, examId: string, sectionId: string, subjectId: string) {
  await assertExamOpen(ctx.inst.id, examId);
  const s = await requireSettings(ctx.inst.id, examId);
  if (s.status === 'approved' || s.status === 'published') {
    throw new UserError(`ফলাফল ${STATUS_LABEL[s.status]} — নম্বর বদলাতে আগে অ্যাডমিন "এন্ট্রিতে ফেরত" দেবেন`);
  }
  if (ctx.role === 'admin') return s;
  if (s.status === 'review') throw new UserError('ফলাফল যাচাই চলছে — এখন শুধু অ্যাডমিন সংশোধন করতে পারেন');
  const [sub] = await db.select().from(resultSubmissions).where(and(
    eq(resultSubmissions.examId, examId), eq(resultSubmissions.sectionId, sectionId), eq(resultSubmissions.subjectId, subjectId),
  ));
  if (sub) throw new UserError('এই বিষয়ের নম্বর জমা দেওয়া হয়েছে — বদলাতে অ্যাডমিনকে খুলে দিতে বলুন');
  return s;
}

/** পুরোনো results.ts-এর জন্য: হিসাব করা ফল (ফলাফল কেন্দ্র চালু না থাকলে null) */
export async function recordsFor(examId: string, studentIds: string[]) {
  let s: { c: Date | null } | undefined;
  try {
    [s] = await db.select({ c: resultSettings.computedAt }).from(resultSettings).where(eq(resultSettings.examId, examId));
  } catch (e) {
    if (isMissingTable(e)) return null; // টেবিল না থাকলে পুরোনো হিসাব
    throw e;
  }
  if (!s?.c) return null;
  const rows = studentIds.length
    ? await db.select().from(resultRecords).where(and(eq(resultRecords.examId, examId), inArray(resultRecords.studentId, studentIds)))
    : [];
  return new Map(rows.map((r) => [r.studentId, r]));
}

export const gpaText = (g: number | null | undefined) => (g == null ? '—' : g.toFixed(2));
export const RECORD_LABEL = { passed: 'উত্তীর্ণ', failed: 'অকৃতকার্য', incomplete: 'অসম্পূর্ণ' } as const;

/** মার্কশিটের QR-এ যাচাইয়ের লিংক: APP_URL থাকলে সেটা, নইলে এই রিকোয়েস্টের ডোমেইন */
export async function verifyUrl(code: string) {
  const env = (process.env.APP_URL ?? '').replace(/\/+$/, '');
  if (env) return `${env}/v/${code}`;
  const { headers } = await import('next/headers');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}/v/${code}`;
}
