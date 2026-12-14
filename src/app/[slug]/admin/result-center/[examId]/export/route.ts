import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { classes, exams, sections, students, subjects } from '@/db/schema';
import { resultEntries, resultRecords } from '@/db/schema-results';
import { canMark, markPermissions } from '@/lib/permissions';
import { getSettings, loadSubjects, RECORD_LABEL } from '@/lib/result-center';
import { componentsOf } from '@/lib/result-engine';
import { memberOrNull } from '@/lib/tenant';
import { pastPlacements, rollSql } from '@/lib/years';

/** CSV ঘর — কমা, উদ্ধৃতি বা নতুন লাইন থাকলে উদ্ধৃতিতে; Excel-এর সূত্র হিসেবে না চলার জন্য =+-@ দিয়ে শুরু হলে ' যোগ */
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][], name: string) =>
  new Response('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      // হেডারে শুধু ASCII চলে — বাংলা নাম filename*-এ
      'content-disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'private, no-store',
    },
  });

/** ?type=template&s=&sub=  — নম্বর পেস্টের টেমপ্লেট;  ?type=tabulation&c=&s=  — পুরো টেবুলেশন */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; examId: string }> }) {
  const { slug, examId } = await params;
  const ctx = await memberOrNull(slug, ['admin', 'teacher']);
  if (!ctx) return new Response('অনুমতি নেই', { status: 403 });
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, ctx.inst.id)) });
  if (!ex || !(await getSettings(ctx.inst.id, ex.id))) return new Response('পাওয়া যায়নি', { status: 404 });
  const q = new URL(req.url).searchParams;

  if (q.get('type') === 'template') {
    const sec = await db.query.sections.findFirst({ where: and(eq(sections.id, q.get('s') ?? ''), eq(sections.institutionId, ctx.inst.id)) });
    const sub = await db.query.subjects.findFirst({ where: and(eq(subjects.id, q.get('sub') ?? ''), eq(subjects.institutionId, ctx.inst.id)) });
    if (!sec || !sub || sub.classId !== sec.classId) return new Response('পাওয়া যায়নি', { status: 404 });
    if (!canMark(await markPermissions(ctx), sec.id, sub.id)) return new Response('অনুমতি নেই', { status: 403 });
    const rule = (await loadSubjects(ctx.inst.id, ex.id, sec.classId)).find((x) => x.subjectId === sub.id)!;
    const comps = componentsOf(rule);
    // বন্ধ বছরে সেই বছরের শাখার তালিকা ও রোল (ইতিহাস থেকে)
    const past = await pastPlacements(ctx.inst.id, ex.yearId, { sectionId: sec.id });
    const list = past
      ? (past.size ? await db.query.students.findMany({ where: inArray(students.id, [...past.keys()]) }) : [])
        .map((s) => ({ ...s, roll: past.get(s.id)!.roll })).sort((a, b) => a.roll - b.roll)
      : await db.query.students.findMany({ where: and(eq(students.sectionId, sec.id), eq(students.status, 'active')), orderBy: asc(students.roll) });
    const ent = list.length ? await db.select().from(resultEntries).where(and(
      eq(resultEntries.examId, ex.id), eq(resultEntries.subjectId, sub.id), inArray(resultEntries.studentId, list.map((s) => s.id)),
    )) : [];
    const em = new Map(ent.map((e) => [`${e.studentId}|${e.component}`, e]));
    return csv([
      ['রোল', ...comps.map((c) => `${c.label} (${c.full})`), 'নাম (পড়া হয় না)'],
      ...list.map((s) => [s.roll, ...comps.map((c) => {
        const e = em.get(`${s.id}|${c.key}`);
        return e ? (e.absent ? 'AB' : e.marks) : '';
      }), s.name]),
    ], `${ex.name}-${sub.name}-${sec.name}.csv`);
  }

  const cls = await db.query.classes.findFirst({ where: and(eq(classes.id, q.get('c') ?? ''), eq(classes.institutionId, ctx.inst.id)) });
  if (!cls) return new Response('শ্রেণি পাওয়া যায়নি', { status: 404 });
  const secId = q.get('s') || undefined;
  const subs = await loadSubjects(ctx.inst.id, ex.id, cls.id);
  const R = await rollSql(ctx.inst.id, ex.yearId); // বন্ধ বছরে সেই বছরের রোল
  const rows = await db.select({ r: resultRecords, name: students.name, roll: R, code: students.code, sec: sections.name })
    .from(resultRecords).innerJoin(students, eq(students.id, resultRecords.studentId)).innerJoin(sections, eq(sections.id, resultRecords.sectionId))
    .where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.classId, cls.id), secId ? eq(resultRecords.sectionId, secId) : undefined));
  rows.sort((a, b) => (a.r.meritClass ?? 1e9) - (b.r.meritClass ?? 1e9) || a.sec.localeCompare(b.sec) || a.roll - b.roll);
  return csv([
    ['শ্রেণিতে মেধা', 'শাখায় মেধা', 'শাখা', 'রোল', 'আইডি', 'নাম', ...subs.flatMap((s) => [s.name, `${s.name} গ্রেড`]), 'মোট', 'GPA', '৪র্থ ছাড়া GPA', 'গ্রেড', 'ফল', 'ফেল বিষয়', 'যাচাই কোড'],
    ...rows.map(({ r, name, roll, code, sec }) => [
      r.meritClass ?? '', r.meritSection ?? '', sec, roll, code, name,
      ...subs.flatMap((s) => {
        const d = r.detail.find((x) => x.subjectId === s.subjectId);
        return d ? [d.absent ? 'AB' : (d.total ?? ''), d.letter ?? ''] : ['', ''];
      }),
      r.total, r.gpa?.toFixed(2) ?? '', r.gpaPlain?.toFixed(2) ?? '', r.letter ?? '', RECORD_LABEL[r.status], r.failedCount, r.verifyCode,
    ]),
  ], `${ex.name}-${cls.name}-tabulation.csv`);
}
