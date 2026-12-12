import { and, desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { resultRecords, resultReviews, resultSettings } from '@/db/schema-results';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { STATUS_LABEL } from '@/lib/result-center';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { enableExam } from './actions';

export const metadata = { title: 'ফলাফল কেন্দ্র' };

export default async function ResultCenter({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const year = await getCurrentYear(inst.id);
  const list = year ? await db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)), orderBy: desc(exams.createdAt) }) : [];
  const [settings, stats, pending] = await Promise.all([
    db.select().from(resultSettings).where(eq(resultSettings.institutionId, inst.id)),
    db.select({
      examId: resultRecords.examId,
      total: sql<number>`count(*)`.mapWith(Number),
      passed: sql<number>`count(*) filter (where ${resultRecords.status} = 'passed')`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${resultRecords.status} <> 'incomplete')`.mapWith(Number),
    }).from(resultRecords).where(eq(resultRecords.institutionId, inst.id)).groupBy(resultRecords.examId),
    db.select({ examId: resultReviews.examId, n: sql<number>`count(*)`.mapWith(Number) }).from(resultReviews)
      .where(and(eq(resultReviews.institutionId, inst.id), eq(resultReviews.status, 'pending'))).groupBy(resultReviews.examId),
  ]);
  const sm = new Map(settings.map((s) => [s.examId, s]));
  const st = new Map(stats.map((s) => [s.examId, s]));
  const pm = new Map(pending.map((p) => [p.examId, p.n]));
  const base = `${instBase(slug)}/admin/result-center`;

  return (
    <>
      <PageHead title="ফলাফল কেন্দ্র" sub={`উন্নত ফলাফল ব্যবস্থা · শিক্ষাবর্ষ ${bn(year?.name ?? '—')}`}>
        {role === 'admin' && <Link className="btn" href={`${base}/combined`}>সম্মিলিত / বার্ষিক ফল</Link>}
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card sm">
          <b>ফলাফল কেন্দ্রে যা যা আছে:</b> CQ/MCQ/ব্যবহারিক আলাদা নম্বর ও আলাদা পাস · ৪র্থ বিষয়ের বোনাস · গ্রেস নম্বর ·
          নিজের গ্রেড স্কেল (GPA ৫, CGPA ৪, কওমি বিভাগ) · অনুপস্থিত (AB) · Excel থেকে পেস্ট · শিক্ষকের "জমা" ·
          যাচাই → অনুমোদন → প্রকাশ · কে কী বদলেছেন তার অডিট · বিশ্লেষণ · QR-যুক্ত মার্কশিট · পুনঃনিরীক্ষণ · বার্ষিক সম্মিলিত ফল ও প্রমোশন।
          <br /><span className="mute">কোনো পরীক্ষায় চালু করলে আগের দেওয়া নম্বর নিজে থেকে চলে আসে। পুরোনো টেবুলেশন, রিপোর্ট কার্ড, অভিভাবক পোর্টাল ও ওয়েবসাইটেও নতুন হিসাবটাই দেখায়।</span>
        </div>
        <div className="g2">
          {list.map((ex) => {
            const s = sm.get(ex.id);
            const t = st.get(ex.id);
            return (
              <div key={ex.id} className="card">
                <div className="hd">
                  <h2>{ex.name}</h2>
                  <span className="chip">{s ? STATUS_LABEL[s.status] : 'ফলাফল কেন্দ্র চালু নয়'}</span>
                </div>
                <p className="sm mute" style={{ marginTop: 0 }}>শুরু {bnDate(ex.startDate)}</p>
                {s && t ? (
                  <>
                    <div className="sm">ফল তৈরি {bn(t.done)} / {bn(t.total)} জন · উত্তীর্ণ {bn(t.passed)} জন{t.done ? ` (${bn(Math.round((t.passed * 100) / t.done))}%)` : ''}</div>
                    <div className="progress" style={{ margin: '6px 0 14px' }}><i style={{ width: `${t.total ? (t.done * 100) / t.total : 0}%` }} /></div>
                  </>
                ) : null}
                {s ? (
                  <div className="row">
                    <Link className="btn p s" href={`${base}/${ex.id}`}>খুলুন</Link>
                    <Link className="btn s" href={`${base}/${ex.id}/entry`}>নম্বর দিন</Link>
                    {role === 'admin' && pm.get(ex.id) ? <Link className="btn s" href={`${base}/${ex.id}/reviews`}>পুনঃনিরীক্ষণ ({bn(pm.get(ex.id)!)})</Link> : null}
                  </div>
                ) : role === 'admin' ? (
                  <form action={enableExam.bind(null, slug, ex.id)}>
                    <SubmitButton className="btn s p">ফলাফল কেন্দ্র চালু করুন</SubmitButton>
                  </form>
                ) : <p className="sm mute">অ্যাডমিন চালু করলে এখানে নম্বর দিতে পারবেন।</p>}
              </div>
            );
          })}
        </div>
        {!list.length && <p className="empty">এ শিক্ষাবর্ষে কোনো পরীক্ষা নেই। আগে "পরীক্ষা ও ফলাফল" থেকে পরীক্ষা তৈরি করুন।</p>}
      </main>
    </>
  );
}
