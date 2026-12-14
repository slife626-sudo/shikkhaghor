import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { ReportCard } from '@/components/ReportCard';
import { instBase } from '@/lib/paths';
import { classResults } from '@/lib/results';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata = { title: 'রিপোর্ট কার্ড' };

/** এক বা একাধিক রিপোর্ট কার্ড — প্রিন্ট করলে প্রতিটা আলাদা পাতায় */
export default async function Cards({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ c?: string; s?: string; st?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, inst.id)) });
  if (!ex || !sp.c) notFound();
  const data = await classResults(inst.id, ex.id, sp.c);
  if (!data) notFound();
  const show = data.results.filter((r) => (sp.st ? r.student.id === sp.st : !sp.s || r.student.sectionId === sp.s));

  return (
    <main className="page">
      <div className="row noprint">
        <Link className="btn" href={`${instBase(slug)}/admin/exams/${ex.id}/results?c=${sp.c}${sp.s ? `&s=${sp.s}` : ''}`}>← টেবুলেশন</Link>
        <PrintButton />
      </div>
      {show.map((r) => (
        <ReportCard key={r.student.id} inst={inst} examName={ex.name} className={data.cls.name} subjects={data.subs}
          r={r} outOf={data.ranked.length} headTitle={term(inst.type, inst.site).head} />
      ))}
      {!show.length && <p className="empty">কোনো শিক্ষার্থী নেই।</p>}
    </main>
  );
}
