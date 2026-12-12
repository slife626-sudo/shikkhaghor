import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { ResultNav } from '@/components/ResultNav';
import { SubmitButton } from '@/components/SubmitButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { COMPONENT_SLOTS, getSettings, KIND_LABEL, loadSubjects } from '@/lib/result-center';
import { passOf, SCALE_PRESETS, scaleToText } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { saveSettings, saveSubjectRules } from '../../actions';

export const metadata = { title: 'নিয়ম ও বিষয় — ফলাফল কেন্দ্র' };

export default async function SettingsPage({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string; ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const s = await getSettings(inst.id, ex.id);
  if (!s) notFound();
  const cls = await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) });
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const subs = c ? await loadSubjects(inst.id, ex.id, c.id) : [];
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  const locked = s.status === 'approved' || s.status === 'published';
  const presetKey = Object.entries(SCALE_PRESETS).find(([, p]) => JSON.stringify(p.scale) === JSON.stringify(s.scale))?.[0] ?? '';

  return (
    <>
      <PageHead title={`নিয়ম ও বিষয় — ${ex.name}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/result-center`}>← সব পরীক্ষা</Link>
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="/settings" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {locked && <p className="alert">ফলাফল অনুমোদিত/প্রকাশিত — এখন শুধু পুনঃনিরীক্ষণের শেষ তারিখ বদলানো যায়। নিয়ম বদলাতে আগে "এন্ট্রিতে ফেরত" দিন।</p>}

        <form className="card" action={saveSettings.bind(null, slug, ex.id)}>
          <h2>গ্রেডিং ও পাসের নিয়ম</h2>
          <div className="fg">
            <label>গ্রেড স্কেল
              <select name="preset" defaultValue={presetKey} disabled={locked}>
                {Object.entries(SCALE_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                <option value="">নিজের মতো (নিচের ঘরে লিখুন)</option>
              </select>
            </label>
            <label>পাস নম্বর (পূর্ণমানের %)<input name="passPct" inputMode="numeric" defaultValue={s.passPct} disabled={locked} /></label>
            <label>৪র্থ বিষয়ের পয়েন্ট থেকে বাদ<input name="optionalBonus" inputMode="decimal" defaultValue={s.optionalBonus} disabled={locked} /></label>
            <label>গ্রেস — এক বিষয়ে সর্বোচ্চ নম্বর<input name="graceMax" inputMode="numeric" defaultValue={s.graceMax} disabled={locked} /></label>
            <label>গ্রেস — সর্বোচ্চ কয়টা বিষয়ে<input name="graceSubjects" inputMode="numeric" defaultValue={s.graceSubjects} disabled={locked} /></label>
            <label>পুনঃনিরীক্ষণের আবেদনের শেষ তারিখ<input name="reviewUntil" type="date" defaultValue={s.reviewUntil ?? ''} /></label>
          </div>
          <label className="sm" style={{ display: 'block', margin: '10px 0' }}>
            <input type="checkbox" name="componentPass" defaultChecked={s.componentPass} disabled={locked} /> CQ, MCQ, ব্যবহারিক — প্রতিটি অংশে আলাদাভাবে পাস করতে হবে
          </label>
          <label className="lb" style={{ display: 'block' }}>নিজের স্কেল (ওপরে "নিজের মতো" বাছলে) — প্রতি লাইনে: সর্বনিম্ন% গ্রেড পয়েন্ট
            <textarea name="scale" rows={8} defaultValue={scaleToText(s.scale)} style={{ width: '100%', fontFamily: 'monospace' }} disabled={locked} />
          </label>
          <p className="sm mute">
            গ্রেস শুধু আবশ্যিক বিষয়ে, মোট নম্বরে অল্পের জন্য ফেল হলে (অংশে ফেল বা অনুপস্থিত হলে নয়)। ৪র্থ বিষয়ে বাদ ২ মানে GP ৫ হলে ৩ যোগ হয়।
            সেভ করলে এই পরীক্ষার সব ফল নতুন করে হিসাব হয়।
          </p>
          <div className="actions"><SubmitButton>নিয়ম সেভ করুন</SubmitButton></div>
        </form>

        <div className="card">
          <h2>বিষয়ের নিয়ম</h2>
          <form className="row" action={`${base}/settings`}>
            <label className="lb">শ্রেণি<select name="c" defaultValue={c?.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <button className="btn">দেখুন</button>
          </form>
          {c && subs.length ? (
            <form action={saveSubjectRules.bind(null, slug, ex.id, c.id)}>
              <div className="scroll">
                <table style={{ fontSize: 14 }}>
                  <thead>
                    <tr>
                      <th>বিষয়</th><th>ধরন</th><th>পূর্ণমান<br /><small className="mute">অংশ না থাকলে</small></th><th>পাস নম্বর<br /><small className="mute">ফাঁকা = {bn(s.passPct)}%</small></th>
                      {COMPONENT_SLOTS.map((k) => <th key={k.key}>{k.label}<br /><small className="mute">পূর্ণমান / পাস</small></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {subs.map((x) => (
                      <tr key={x.subjectId}>
                        <td><b>{x.name}</b><br /><small className="mute">এখন পাস {bn(passOf(x, s.passPct))}</small></td>
                        <td>
                          <select name={`k_${x.subjectId}`} defaultValue={x.kind} disabled={locked}>
                            {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        </td>
                        <td style={{ width: 90 }}><input name={`f_${x.subjectId}`} inputMode="numeric" defaultValue={x.components.length ? '' : x.full} placeholder={x.components.length ? '—' : ''} disabled={locked} /></td>
                        <td style={{ width: 90 }}><input name={`p_${x.subjectId}`} inputMode="numeric" defaultValue={x.pass ?? ''} disabled={locked} /></td>
                        {COMPONENT_SLOTS.map((k) => {
                          const comp = x.components.find((y) => y.key === k.key);
                          return (
                            <td key={k.key} style={{ whiteSpace: 'nowrap' }}>
                              <input name={`cf_${x.subjectId}_${k.key}`} inputMode="numeric" defaultValue={comp?.full ?? ''} style={{ width: 60 }} aria-label={`${x.name} ${k.label} পূর্ণমান`} disabled={locked} />
                              {' / '}
                              <input name={`cp_${x.subjectId}_${k.key}`} inputMode="decimal" defaultValue={comp?.pass ?? ''} style={{ width: 60 }} aria-label={`${x.name} ${k.label} পাস`} disabled={locked} />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="sm mute">
                উদাহরণ (SSC বিজ্ঞান): পদার্থ — CQ ৫০/১৭, MCQ ২৫/৮, ব্যবহারিক ২৫/৮। অংশ দিলে পূর্ণমান অংশগুলোর যোগফল।
                ঐচ্ছিক ধরনের বিষয় শ্রেণিতে একটাই হলে সবার ৪র্থ বিষয় সেটা; একাধিক হলে "৪র্থ বিষয়" পাতায় প্রত্যেকের জন্য বাছুন।
                নম্বর দেওয়ার পর অংশ বদলালে আগের অংশের নম্বর আর ধরা হবে না — নতুন করে দিতে হবে।
              </p>
              <div className="actions"><SubmitButton>বিষয়ের নিয়ম সেভ করুন</SubmitButton></div>
            </form>
          ) : <p className="empty">এই শ্রেণিতে কোনো বিষয় নেই।</p>}
        </div>
      </main>
    </>
  );
}
