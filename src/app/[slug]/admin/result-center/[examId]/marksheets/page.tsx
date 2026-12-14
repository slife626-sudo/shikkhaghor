import { activeClasses, getConfig } from '@/lib/config';
import { and, asc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, guardians, sections, students } from '@/db/schema';
import { resultRecords } from '@/db/schema-results';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { Marksheet } from '@/components/Marksheet';
import { PrintButton } from '@/components/PrintButton';
import { ResultNav } from '@/components/ResultNav';
import { instBase } from '@/lib/paths';
import { getSettings, verifyUrl } from '@/lib/result-center';
import { requireMember } from '@/lib/tenant';
import { rollSql } from '@/lib/years';
import { term } from '@/lib/terms';

export const metadata = { title: 'মার্কশিট — ফলাফল কেন্দ্র' };

/** এক বা একাধিক মার্কশিট — প্রিন্টে প্রতিটি আলাদা পাতায় */
export default async function Marksheets({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string; s?: string; st?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const settings = await getSettings(inst.id, ex.id);
  if (!settings) notFound();
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  if (!cls.length) notFound();
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const secs = await db.query.sections.findMany({ where: eq(sections.classId, c.id), orderBy: asc(sections.name) });
  const sec = secs.find((x) => x.id === sp.s);

  const R = await rollSql(inst.id, ex.yearId); // বন্ধ বছরে সেই বছরের রোল
  const rows = (await db.select({ r: resultRecords, s: students, father: guardians.name, sec: sections.name, roll: R })
    .from(resultRecords)
    .innerJoin(students, eq(students.id, resultRecords.studentId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .innerJoin(sections, eq(sections.id, resultRecords.sectionId))
    .where(and(
      eq(resultRecords.examId, ex.id), eq(resultRecords.classId, c.id),
      sec ? eq(resultRecords.sectionId, sec.id) : undefined, sp.st ? eq(resultRecords.studentId, sp.st) : undefined,
    ))
    .orderBy(asc(sections.name), R))
    .map((x) => ({ ...x, s: { ...x.s, roll: x.roll } }));
  const [{ n: outOf }] = await db.select({ n: sql<number>`count(*) filter (where ${resultRecords.meritClass} is not null)`.mapWith(Number) })
    .from(resultRecords).where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.classId, c.id)));
  const urls = await Promise.all(rows.map((x) => verifyUrl(x.r.verifyCode)));
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;

  return (
    <main className="page">
      <div className="noprint" style={{ display: 'grid', gap: 12 }}>
        <ResultNav base={base} active="/marksheets" admin={role === 'admin'} />
        <form className="card row" action={`${base}/marksheets`}>
          <label className="lb">শ্রেণি<AutoSubmitSelect name="c" defaultValue={c.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</AutoSubmitSelect></label>
          <label className="lb">শাখা<select name="s" defaultValue={sec?.id ?? ''}><option value="">সব শাখা</option>{secs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <button className="btn">দেখুন</button>
          <PrintButton />
        </form>
        {settings.status !== 'published' && <p className="alert">ফলাফল এখনো প্রকাশিত হয়নি — এগুলো খসড়া। প্রকাশের আগে QR যাচাই পাতায় "পাওয়া যায়নি" দেখাবে।</p>}
        {sp.st && <p><Link href={`${base}/marksheets?c=${c.id}`}>← পুরো শ্রেণি</Link></p>}
      </div>
      {rows.map(({ r, s, father, sec: sn }, i) => (
        <Marksheet key={r.studentId} inst={inst} examName={ex.name} className={c.name} section={sn}
          student={{ name: s.name, roll: s.roll, code: s.code }} father={father} rec={r} scale={settings.scale}
          verifyUrl={urls[i]} headTitle={term(inst.type, inst.site).head} outOf={outOf} opt={getConfig(inst.site, inst.type).marksheet} />
      ))}
      {!rows.length && <p className="empty">কোনো ফল নেই। আগে নম্বর দিন।</p>}
    </main>
  );
}
