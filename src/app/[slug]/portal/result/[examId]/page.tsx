import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { ReportCard } from '@/components/ReportCard';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { classResults } from '@/lib/results';
import { term } from '@/lib/terms';

export const metadata = { title: 'রিপোর্ট কার্ড' };

export default async function PortalResult({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string }>;
}) {
  const { slug, examId } = await params;
  const { c } = await searchParams;
  const { inst, kids } = await requireGuardian(slug);
  const kid = kids.find((k) => k.id === c) ?? kids[0];
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id), eq(exams.published, true)) });
  if (!ex || !kid) notFound();
  const data = await classResults(inst.id, ex.id, kid.classId);
  const r = data?.results.find((x) => x.student.id === kid.id);
  if (!data || !r) notFound();
  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/portal?c=${kid.id}`}>← পোর্টাল</Link><PrintButton /></div>
      <ReportCard inst={inst} examName={ex.name} className={data.cls.name} subjects={data.subs} r={r} outOf={data.ranked.length} headTitle={term(inst.type).head} />
    </main>
  );
}
