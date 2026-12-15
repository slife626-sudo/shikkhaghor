import 'server-only';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db, withTx } from '@/db';
import { academicYears, classes, exams, institutions, invoices, sections, students } from '@/db/schema';
import { resultCombos, resultRecords, resultSettings, type SubjectDetail } from '@/db/schema-results';
import { studentYears, yearClosings, type ClosingSummary } from '@/db/schema-years';
import { orEmpty } from './db-ready';
import { engineSettings } from './result-center';
import { combineClass, promotionOf, type Promotion } from './result-engine';
import { plan, type PAction, type PClass, type PStudent } from './promotion';
import { UserError } from './users';

export type Suggest = { p: Promotion; merit: number | null };

/** সব শ্রেণি শাখাসহ, ক্রম অনুযায়ী */
export async function classesWithSections(institutionId: string): Promise<PClass[]> {
  const [cls, secs] = await Promise.all([
    db.query.classes.findMany({ where: eq(classes.institutionId, institutionId), orderBy: asc(classes.sortOrder) }),
    db.query.sections.findMany({ where: eq(sections.institutionId, institutionId), orderBy: asc(sections.name) }),
  ]);
  return cls.map((c) => ({ id: c.id, name: c.name, sortOrder: c.sortOrder, sections: secs.filter((s) => s.classId === c.id).map((s) => ({ id: s.id, name: s.name })) }));
}

/** চলতি বছরের সক্রিয় শিক্ষার্থী — যাদের নিয়ে বর্ষ সমাপনী */
export async function yearStudents(institutionId: string, yearId: string) {
  return db.select({ id: students.id, name: students.name, roll: students.roll, code: students.code, classId: students.classId, sectionId: students.sectionId })
    .from(students)
    .where(and(eq(students.institutionId, institutionId), eq(students.yearId, yearId), eq(students.status, 'active')))
    .orderBy(asc(students.roll));
}

/** ফলাফলের ভিত্তি বাছাইয়ের জন্য: চলতি বছরের সম্মিলিত ফল আর ফলাফল কেন্দ্রের পরীক্ষা */
export async function resultSources(institutionId: string, yearId: string) {
  const [combos, exs] = await Promise.all([
    orEmpty(db.select({ id: resultCombos.id, name: resultCombos.name }).from(resultCombos)
      .where(and(eq(resultCombos.institutionId, institutionId), eq(resultCombos.yearId, yearId))).orderBy(desc(resultCombos.createdAt))),
    orEmpty(db.select({ id: exams.id, name: exams.name }).from(exams).innerJoin(resultSettings, eq(resultSettings.examId, exams.id))
      .where(and(eq(exams.institutionId, institutionId), eq(exams.yearId, yearId))).orderBy(desc(exams.createdAt))),
  ]);
  return [
    ...combos.map((c) => ({ key: `combo:${c.id}`, label: `সম্মিলিত ফল — ${c.name}` })),
    ...exs.map((e) => ({ key: `exam:${e.id}`, label: `পরীক্ষা — ${e.name}` })),
  ];
}

/**
 * কে উত্তীর্ণ আর শ্রেণিতে মেধাক্রম — বাছাই করা সম্মিলিত ফল বা পরীক্ষা থেকে।
 * কিছু বাছাই না থাকলে ফাঁকা (তখন সবাই "উন্নীত" হিসেবে আসে, হাতে বদলানো যায়)।
 */
export async function suggestions(
  institutionId: string, yearId: string, source: string, stu: { id: string; roll: number; classId: string; sectionId: string }[],
): Promise<Map<string, Suggest>> {
  const out = new Map<string, Suggest>();
  const [kind, id] = source.split(':');
  if (!id || !stu.length) return out;
  const ids = stu.map((s) => s.id);
  if (kind === 'exam') {
    const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, institutionId), eq(exams.yearId, yearId)) });
    if (!ex) return out;
    const recs = await db.select({ s: resultRecords.studentId, st: resultRecords.status, m: resultRecords.meritClass }).from(resultRecords)
      .where(and(eq(resultRecords.examId, ex.id), inArray(resultRecords.studentId, ids)));
    for (const r of recs) out.set(r.s, { p: r.st === 'passed' ? 'promoted' : r.st === 'failed' ? 'detained' : 'incomplete', merit: r.m });
    return out;
  }
  if (kind !== 'combo') return out;
  const [combo] = await db.select().from(resultCombos)
    .where(and(eq(resultCombos.id, id), eq(resultCombos.institutionId, institutionId), eq(resultCombos.yearId, yearId)));
  if (!combo || !combo.parts.length) return out;
  const partIds = combo.parts.map((p) => p.examId);
  const exs = await db.query.exams.findMany({ where: and(eq(exams.institutionId, institutionId), inArray(exams.id, partIds)), orderBy: asc(exams.createdAt) });
  if (exs.length !== partIds.length) return out;
  const ordered = exs.map((e) => ({ exam: e, weight: combo.parts.find((p) => p.examId === e.id)!.weight }));
  const [settings] = await db.select().from(resultSettings).where(eq(resultSettings.examId, ordered[ordered.length - 1].exam.id));
  if (!settings) return out;
  const recs = await db.select({ e: resultRecords.examId, s: resultRecords.studentId, d: resultRecords.detail }).from(resultRecords)
    .where(and(inArray(resultRecords.examId, partIds), inArray(resultRecords.studentId, ids)));
  const byClass = new Map<string, typeof stu>();
  stu.forEach((s) => byClass.set(s.classId, [...(byClass.get(s.classId) ?? []), s]));
  for (const list of byClass.values()) {
    const inClass = new Set(list.map((s) => s.id));
    const parts = ordered.map((o) => ({
      weight: o.weight,
      detail: new Map<string, SubjectDetail[]>(recs.filter((r) => r.e === o.exam.id && inClass.has(r.s)).map((r) => [r.s, r.d])),
    }));
    for (const r of combineClass(parts, engineSettings(settings), list)) {
      out.set(r.studentId, { p: promotionOf(r, combo.promoteMaxFail), merit: r.meritClass });
    }
  }
  return out;
}

/** শেষ বর্ষ সমাপনী (ফিরিয়ে না নেওয়া) — SQL আপডেট না থাকলে null */
export async function lastClosing(institutionId: string) {
  const [c] = await db.select().from(yearClosings)
    .where(and(eq(yearClosings.institutionId, institutionId), isNull(yearClosings.undoneAt)))
    .orderBy(desc(yearClosings.createdAt)).limit(1);
  return c ?? null;
}

export type RunInput = {
  institutionId: string; userId: string;
  yearName: string; start: string; end: string;
  actions: Map<string, PAction>; targets: Map<string, string>; rollMode: 'merit' | 'old'; source: string; sessionFee: boolean;
  /** ফর্মের "মেধাক্রম" ঘর (ফল থেকে আগে বসানো বা হাতে লেখা); ফর্মে যার ঘর ছিল না তার জন্য ফল থেকে */
  merit: Map<string, number | null>;
};

/**
 * বর্ষ সমাপনী — সবকিছু একটা ট্রানজ্যাকশনে (মাঝপথে ভুল হলে কিছুই বদলায় না):
 * নতুন শিক্ষাবর্ষ → এই বছরের শ্রেণি-রোলের ছাপ (student_years) → শিক্ষার্থীদের নতুন বছরে নতুন শ্রেণি-রোল →
 * বিদায়/ছেড়ে যাওয়া চিহ্নিত → চাইলে সেশন ফি → নতুন বছর চলতি।
 */
export async function runClosing(o: RunInput) {
  const cur = await db.query.academicYears.findFirst({ where: and(eq(academicYears.institutionId, o.institutionId), eq(academicYears.isCurrent, true)) });
  if (!cur) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
  const name = o.yearName.trim().slice(0, 40);
  if (!name) throw new UserError('নতুন শিক্ষাবর্ষের নাম দিন');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.start) || !/^\d{4}-\d{2}-\d{2}$/.test(o.end) || o.end <= o.start) throw new UserError('নতুন শিক্ষাবর্ষের শুরু ও শেষের তারিখ সঠিক নয়');
  const dup = await db.query.academicYears.findFirst({ where: and(eq(academicYears.institutionId, o.institutionId), eq(academicYears.name, name)) });
  if (dup) throw new UserError(`"${name}" নামে শিক্ষাবর্ষ আগেই আছে — অন্য নাম দিন`);

  const [cls, stu] = await Promise.all([classesWithSections(o.institutionId), yearStudents(o.institutionId, cur.id)]);
  if (!stu.length) throw new UserError('এই শিক্ষাবর্ষে কোনো সক্রিয় শিক্ষার্থী নেই');
  const sug = o.rollMode === 'merit' && o.source ? await suggestions(o.institutionId, cur.id, o.source, stu) : new Map<string, Suggest>();
  const ps: PStudent[] = stu.map((s) => ({
    id: s.id, classId: s.classId, sectionId: s.sectionId, roll: s.roll,
    merit: o.merit.has(s.id) ? o.merit.get(s.id)! : sug.get(s.id)?.merit ?? null,
  }));
  const p = plan(cls, ps, o.actions, o.targets, o.rollMode);
  if (p.errors.length) throw new UserError(p.errors.join(' · '));

  const fee = new Map((await db.select({ id: classes.id, fee: classes.admissionFee }).from(classes).where(eq(classes.institutionId, o.institutionId))).map((c) => [c.id, c.fee]));
  const feeRef = `admission-${name}`;
  const feeRows = o.sessionFee
    ? p.moves.filter((m) => (fee.get(m.classId) ?? 0) > 0).map((m) => ({
      institutionId: o.institutionId, studentId: m.id, kind: 'admission' as const, ref: feeRef,
      label: `ভর্তি / সেশন ফি — ${name}`, amount: fee.get(m.classId)!, dueDate: o.start,
    }))
    : [];
  const outcome = new Map<string, 'promoted' | 'retained' | 'graduated' | 'left'>([
    ...p.moves.map((m) => [m.id, m.outcome] as const), ...p.graduated.map((id) => [id, 'graduated'] as const), ...p.left.map((id) => [id, 'left'] as const),
  ]);
  const summary: ClosingSummary = {
    promoted: p.moves.filter((m) => m.outcome === 'promoted').length, retained: p.moves.filter((m) => m.outcome === 'retained').length,
    graduated: p.graduated.length, left: p.left.length, sessionFee: o.sessionFee, feeRef: o.sessionFee ? feeRef : null, feeInvoices: feeRows.length,
  };

  await withTx(async (tx) => {
    const [ny] = await tx.insert(academicYears).values({ institutionId: o.institutionId, name, startDate: o.start, endDate: o.end, isCurrent: false }).returning();
    for (let i = 0; i < stu.length; i += 400) {
      await tx.insert(studentYears).values(stu.slice(i, i + 400).map((s) => ({
        studentId: s.id, yearId: cur.id, institutionId: o.institutionId, classId: s.classId, sectionId: s.sectionId, roll: s.roll,
        outcome: outcome.get(s.id) ?? 'retained',
      })));
    }
    for (let i = 0; i < p.moves.length; i += 400) {
      const json = JSON.stringify(p.moves.slice(i, i + 400).map((m) => ({ id: m.id, c: m.classId, s: m.sectionId, r: m.roll })));
      await tx.execute(sql`update students set year_id = ${ny.id}, class_id = v.c, section_id = v.s, roll = v.r
        from json_to_recordset(${json}::json) as v(id uuid, c uuid, s uuid, r int)
        where students.id = v.id and students.institution_id = ${o.institutionId}`);
    }
    if (p.graduated.length) await tx.update(students).set({ status: 'graduated' }).where(and(eq(students.institutionId, o.institutionId), inArray(students.id, p.graduated)));
    if (p.left.length) await tx.update(students).set({ status: 'left' }).where(and(eq(students.institutionId, o.institutionId), inArray(students.id, p.left)));
    for (let i = 0; i < feeRows.length; i += 400) await tx.insert(invoices).values(feeRows.slice(i, i + 400)).onConflictDoNothing();
    await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.institutionId, o.institutionId));
    await tx.update(academicYears).set({ isCurrent: true }).where(eq(academicYears.id, ny.id));
    await tx.insert(yearClosings).values({ institutionId: o.institutionId, fromYearId: cur.id, toYearId: ny.id, toYearName: name, summary, byUser: o.userId });
    // পরের বছরের জন্য শ্রেণির ধারা মনে রাখা
    const map = JSON.stringify({ promoteMap: Object.fromEntries(o.targets) });
    await tx.update(institutions).set({
      site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${map}::jsonb)`,
    }).where(eq(institutions.id, o.institutionId));
  });
  return { name, ...summary };
}

/** শেষ বর্ষ সমাপনী ফিরিয়ে নেওয়া যাবে কি — না গেলে কারণ */
export async function undoBlocker(institutionId: string, c: { fromYearId: string; toYearId: string | null }) {
  if (!c.toYearId) return 'নতুন শিক্ষাবর্ষ আর নেই';
  const cur = await db.query.academicYears.findFirst({ where: and(eq(academicYears.institutionId, institutionId), eq(academicYears.isCurrent, true)) });
  if (cur?.id !== c.toYearId) return 'চলতি শিক্ষাবর্ষ বদলে গেছে';
  const [[ex], [fresh]] = await Promise.all([
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(exams).where(eq(exams.yearId, c.toYearId)),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students).where(and(
      eq(students.yearId, c.toYearId),
      sql`not exists (select 1 from ${studentYears} where ${studentYears.studentId} = ${students.id} and ${studentYears.yearId} = ${c.fromYearId})`,
    )),
  ]);
  if (ex.n) return `নতুন বছরে ${ex.n}টি পরীক্ষা তৈরি হয়েছে`;
  if (fresh.n) return `নতুন বছরে ${fresh.n} জন নতুন ভর্তি হয়েছে`;
  return '';
}

/**
 * শেষ বর্ষ সমাপনী ফিরিয়ে নেওয়া: সবাই আগের শ্রেণি-রোল-অবস্থায়, আগের বছর চলতি, নতুন বছর মুছে যায়।
 * সেশন ফির যে ইনভয়েসে কোনো টাকা জমা হয়নি সেগুলো মোছে; টাকা জমা হওয়াগুলো থেকে যায়।
 */
export async function undoClosing(institutionId: string, id: string) {
  const [c] = await db.select().from(yearClosings).where(and(eq(yearClosings.id, id), eq(yearClosings.institutionId, institutionId), isNull(yearClosings.undoneAt)));
  const last = await lastClosing(institutionId);
  if (!c || !last || last.id !== c.id) throw new UserError('শুধু সবশেষ বর্ষ সমাপনী ফিরিয়ে নেওয়া যায়');
  const why = await undoBlocker(institutionId, c);
  if (why) throw new UserError(`ফিরিয়ে নেওয়া যাবে না — ${why}`);
  const toYear = c.toYearId!;
  let kept = 0;
  await withTx(async (tx) => {
    if (c.summary.feeRef) {
      await tx.execute(sql`delete from invoices i using student_years sy
        where sy.year_id = ${c.fromYearId} and sy.student_id = i.student_id and i.ref = ${c.summary.feeRef} and i.paid = 0
          and i.institution_id = ${institutionId}
          and not exists (select 1 from payment_lines pl where pl.invoice_id = i.id)`);
      const [k] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(invoices)
        .where(and(eq(invoices.institutionId, institutionId), eq(invoices.ref, c.summary.feeRef)));
      kept = k.n;
    }
    await tx.execute(sql`update students set year_id = sy.year_id, class_id = sy.class_id, section_id = sy.section_id, roll = sy.roll, status = 'active'
      from student_years sy where sy.student_id = students.id and sy.year_id = ${c.fromYearId} and students.institution_id = ${institutionId}`);
    await tx.delete(studentYears).where(and(eq(studentYears.institutionId, institutionId), eq(studentYears.yearId, c.fromYearId)));
    await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.institutionId, institutionId));
    await tx.update(academicYears).set({ isCurrent: true }).where(eq(academicYears.id, c.fromYearId));
    await tx.update(yearClosings).set({ undoneAt: new Date() }).where(eq(yearClosings.id, c.id));
    await tx.delete(academicYears).where(and(eq(academicYears.id, toYear), ne(academicYears.id, c.fromYearId)));
  });
  return kept;
}
