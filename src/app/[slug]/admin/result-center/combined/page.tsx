import { and, asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { resultCombos, resultSettings } from '@/db/schema-results';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { STATUS_LABEL } from '@/lib/result-center';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { createCombo, deleteCombo } from '../actions';

export const metadata = { title: 'সম্মিলিত ফল — ফলাফল কেন্দ্র' };

export default async function Combined({ searchParams, params }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const year = await getCurrentYear(inst.id);
  const [exs, settings, combos] = year ? await Promise.all([
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)), orderBy: asc(exams.createdAt) }),
    db.select().from(resultSettings).where(eq(resultSettings.institutionId, inst.id)),
    db.select().from(resultCombos).where(and(eq(resultCombos.institutionId, inst.id), eq(resultCombos.yearId, year.id))).orderBy(desc(resultCombos.createdAt)),
  ]) : [[], [], []];
  const sm = new Map(settings.map((s) => [s.examId, s]));
  const en = new Map(exs.map((e) => [e.id, e.name]));
  const adv = exs.filter((e) => sm.has(e.id));
  const base = `${instBase(slug)}/admin/result-center`;

  return (
    <>
      <PageHead title="সম্মিলিত / বার্ষিক ফল" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')}`}>
        <Link className="btn" href={base}>← ফলাফল কেন্দ্র</Link>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="g2">
          {combos.map((c) => (
            <div key={c.id} className="card">
              <div className="hd"><h2>{c.name}</h2></div>
              <p className="sm">{c.parts.map((p) => `${en.get(p.examId) ?? '?'} ${bn(p.weight)}%`).join(' + ')}</p>
              <p className="sm mute">শর্তসাপেক্ষে উত্তীর্ণ: সর্বোচ্চ {bn(c.promoteMaxFail)} বিষয়ে ফেল</p>
              <div className="row">
                <Link className="btn p s" href={`${base}/combined/${c.id}`}>ফল ও প্রমোশন তালিকা</Link>
                <form action={deleteCombo.bind(null, slug, c.id)}><button className="btn s d">মুছুন</button></form>
              </div>
            </div>
          ))}
        </div>
        {!combos.length && <p className="empty">এখনো কোনো সম্মিলিত ফল তৈরি হয়নি।</p>}

        <form className="card" action={createCombo.bind(null, slug)}>
          <h2>নতুন সম্মিলিত ফল</h2>
          {adv.length < 2 ? (
            <p className="alert">অন্তত দুটো পরীক্ষায় ফলাফল কেন্দ্র চালু থাকতে হবে।</p>
          ) : (
            <>
              <label className="lb" style={{ display: 'block', marginBottom: 10 }}>নাম<input name="name" required placeholder="যেমন বার্ষিক চূড়ান্ত ফল ২০২৬" /></label>
              <table style={{ fontSize: 14 }}>
                <thead><tr><th>পরীক্ষা</th><th>অবস্থা</th><th>ভার (%)</th></tr></thead>
                <tbody>
                  {adv.map((e) => (
                    <tr key={e.id}>
                      <td>{e.name}</td><td className="sm">{STATUS_LABEL[sm.get(e.id)!.status]}</td>
                      <td style={{ width: 120 }}><input name={`w_${e.id}`} inputMode="decimal" placeholder="০" aria-label={`${e.name}-এর ভার`} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <label className="lb" style={{ display: 'block', margin: '10px 0' }}>কয়টা বিষয়ে ফেল করেও শর্তসাপেক্ষে উত্তীর্ণ (০ = কেউ নয়)
                <input name="promoteMaxFail" inputMode="numeric" defaultValue="0" style={{ maxWidth: 120 }} />
              </label>
              <p className="sm mute">
                ভারের যোগফল ১০০ হবে (যেমন অর্ধবার্ষিক ৩০ + বার্ষিক ৭০)। প্রতিটি বিষয়ে প্রতিটি পরীক্ষার শতাংশের ভারযুক্ত গড় নিয়ে,
                শেষ পরীক্ষার পূর্ণমান, গ্রেড স্কেল ও ৪র্থ বিষয়ের নিয়মে চূড়ান্ত গ্রেড ও GPA হিসাব হয়। কোনো পরীক্ষায় কোনো বিষয়ের নম্বর না থাকলে সেই শিক্ষার্থীর ফল "অসম্পূর্ণ"।
              </p>
              <div className="actions"><SubmitButton>তৈরি করুন</SubmitButton></div>
            </>
          )}
        </form>
      </main>
    </>
  );
}
