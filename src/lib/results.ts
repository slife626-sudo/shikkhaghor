import 'server-only';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { classes, exams, guardians, marks, sections, students, subjects } from '@/db/schema';
import { computeResult } from './grading';
import { recordsFor } from './result-center';
import { pastPlacements } from './years';

export type StudentResult = {
  student: typeof students.$inferSelect;
  section: string;
  father: string;
  detail: ReturnType<typeof computeResult>['detail'];
  total: number; gpa: number | null; fail: boolean; missing: number; letter: string | null;
  merit: number | null;
};

/**
 * একটা পরীক্ষায় একটা শ্রেণির (বা একটা শাখার) সবার ফল ও মেধাক্রম।
 * মেধাক্রম: আগে উত্তীর্ণরা, তারপর GPA বেশি, তারপর মোট নম্বর বেশি। নম্বর অসম্পূর্ণ হলে মেধাক্রম নেই।
 */
export async function classResults(institutionId: string, examId: string, classId: string, sectionId?: string) {
  const [exam, cls, subs, secs] = await Promise.all([
    db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, institutionId)) }),
    db.query.classes.findFirst({ where: and(eq(classes.id, classId), eq(classes.institutionId, institutionId)) }),
    db.query.subjects.findMany({ where: eq(subjects.classId, classId), orderBy: asc(subjects.sortOrder) }),
    db.query.sections.findMany({ where: eq(sections.classId, classId) }),
  ]);
  if (!exam || !cls) return null;
  // বছর বন্ধ হয়ে গেলে (উন্নীতকরণের পর) সেই বছরের শ্রেণি-শাখা-রোল ইতিহাস থেকে
  const past = await pastPlacements(institutionId, exam.yearId, { classId, sectionId });
  const rows = past
    ? (past.size ? await db.select({ s: students, father: guardians.name }).from(students)
      .innerJoin(guardians, eq(guardians.id, students.guardianId))
      .where(and(eq(students.institutionId, institutionId), inArray(students.id, [...past.keys()]))) : [])
      .map((r) => ({ ...r, s: { ...r.s, ...past.get(r.s.id)! } }))
      .sort((a, b) => a.s.roll - b.s.roll)
    : await db
      .select({ s: students, father: guardians.name })
      .from(students)
      .innerJoin(guardians, eq(guardians.id, students.guardianId))
      .where(and(
        eq(students.institutionId, institutionId), eq(students.classId, classId), eq(students.status, 'active'),
        sectionId ? eq(students.sectionId, sectionId) : undefined,
      ))
      .orderBy(asc(students.roll));
  const ids = rows.map((r) => r.s.id);
  const mk = ids.length ? await db.select().from(marks).where(and(eq(marks.examId, examId), inArray(marks.studentId, ids))) : [];
  const m = new Map(mk.map((x) => [`${x.studentId}|${x.subjectId}`, x.marks]));
  const secName = new Map(secs.map((s) => [s.id, s.name]));

  // ফলাফল কেন্দ্র চালু থাকলে সেখানকার হিসাব (অংশ, ৪র্থ বিষয়, গ্রেস, মেধাক্রম) দেখানো হয়
  const recs = await recordsFor(examId, ids);
  if (recs) {
    const results: StudentResult[] = rows.map(({ s, father }) => {
      const rec = recs.get(s.id);
      const detail = subs.map((sub) => {
        const d = rec?.detail.find((x) => x.subjectId === sub.id);
        return { subjectId: sub.id, fullMarks: d?.full ?? sub.fullMarks, marks: d?.total ?? null, letter: d?.letter ?? null, point: d?.point ?? null };
      }) as unknown as StudentResult['detail'];
      const missing = rec ? (rec.status === 'incomplete' ? Math.max(1, rec.detail.filter((d) => d.total == null).length) : 0) : subs.length;
      return {
        student: s, section: secName.get(s.sectionId) ?? '', father, detail,
        total: rec?.total ?? 0, gpa: rec && rec.status !== 'incomplete' ? rec.gpa : null, fail: rec?.status === 'failed',
        missing, letter: rec && rec.status !== 'incomplete' ? rec.letter : null,
        merit: rec ? (sectionId ? rec.meritSection : rec.meritClass) : null,
      };
    });
    const ranked = results.filter((r) => r.gpa != null && r.merit != null).sort((a, b) => a.merit! - b.merit!);
    const entered = mk.length, needed = ids.length * subs.length;
    return { exam, cls, subs, results, ranked, progress: needed ? Math.min(100, Math.round((entered * 100) / needed)) : 0 };
  }

  const results: StudentResult[] = rows.map(({ s, father }) => {
    const r = computeResult(subs.map((sub) => ({ subjectId: sub.id, fullMarks: sub.fullMarks, marks: m.get(`${s.id}|${sub.id}`) ?? null })));
    return { student: s, section: secName.get(s.sectionId) ?? '', father, ...r, merit: null };
  });
  const ranked = results.filter((r) => r.gpa != null)
    .sort((a, b) => Number(a.fail) - Number(b.fail) || b.gpa! - a.gpa! || b.total - a.total);
  ranked.forEach((r, i) => { r.merit = i + 1; });

  const entered = mk.length, needed = ids.length * subs.length;
  return { exam, cls, subs, results, ranked, progress: needed ? Math.round((entered * 100) / needed) : 0 };
}

/** একটা পরীক্ষায় পুরো প্রতিষ্ঠানের নম্বর এন্ট্রি কতটা হয়েছে (%) */
export async function examProgress(institutionId: string, examId: string) {
  const stu = await db.select({ id: students.id, classId: students.classId }).from(students)
    .where(and(eq(students.institutionId, institutionId), eq(students.status, 'active')));
  const subs = await db.select({ classId: subjects.classId }).from(subjects).where(eq(subjects.institutionId, institutionId));
  const perClass = new Map<string, number>();
  subs.forEach((s) => perClass.set(s.classId, (perClass.get(s.classId) ?? 0) + 1));
  const needed = stu.reduce((a, s) => a + (perClass.get(s.classId) ?? 0), 0);
  const have = await db.select({ id: marks.studentId }).from(marks).where(eq(marks.examId, examId));
  return needed ? Math.min(100, Math.round((have.length * 100) / needed)) : 0;
}
