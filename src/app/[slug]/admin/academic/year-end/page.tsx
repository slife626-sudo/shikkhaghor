import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import { missingTables, YEAR_TABLES } from '@/lib/db-ready';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { ACTION_LABEL, defaultTarget, GRADUATE, nextYearName, type PAction } from '@/lib/promotion';
import { classesWithSections, lastClosing, resultSources, suggestions, undoBlocker, yearStudents } from '@/lib/promotion-server';
import { PROMOTION_LABEL } from '@/lib/result-engine';
import { getCurrentYear } from '@/lib/tenant';
import { closeYear, undoYear } from './actions';

export const metadata = { title: 'বর্ষ সমাপনী ও উন্নীতকরণ' };

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addYear = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
};

export default async function YearEnd({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string; ok?: string; e?: string; n?: string; k?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const p = await permsFor(slug, ['admin']);
  const missing = await missingTables(YEAR_TABLES);
  if (missing.length) return <SetupNeeded title="বর্ষ সমাপনী ও উন্নীতকরণ" file="neon-update-9.sql" missing={missing} />;
  const inst = p.inst;
  const cur = await getCurrentYear(inst.id);
  const base = `${instBase(slug)}/admin/academic`;
  const here = `${base}/year-end`;

  const [cls, stu, sources, last] = await Promise.all([
    classesWithSections(inst.id), cur ? yearStudents(inst.id, cur.id) : Promise.resolve([]),
    cur ? resultSources(inst.id, cur.id) : Promise.resolve([]), lastClosing(inst.id),
  ]);
  const src = sources.some((x) => x.key === sp.src) ? sp.src! : '';
  const sug = cur && src ? await suggestions(inst.id, cur.id, src, stu) : new Map();
  const blocker = last ? await undoBlocker(inst.id, last) : '';
  const off = new Set(p.cfg.inactiveClasses);
  const groups = cls.map((c) => ({ c, list: stu.filter((s) => s.classId === c.id) })).filter((g) => g.list.length);
  const secName = new Map(cls.flatMap((c) => c.sections.map((s) => [s.id, s.name] as const)));
  const start = cur ? addDays(cur.endDate, 1) : '';
  const defaultAction = (id: string): PAction => (sug.get(id)?.p === 'detained' ? 'retain' : 'promote');
  const count = { promote: 0, retain: 0 };
  stu.forEach((s) => { count[defaultAction(s.id) === 'retain' ? 'retain' : 'promote']++; });

  return (
    <>
      <PageHead title="বর্ষ সমাপনী ও উন্নীতকরণ" sub={`চলতি শিক্ষাবর্ষ ${bn(cur?.name ?? '—')} · ${bn(stu.length)} জন সক্রিয় শিক্ষার্থী`}>
        <Link className="btn" href={base}>← একাডেমিক সেটআপ</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {sp.ok === 'done' && <p className="alert ok">বর্ষ সমাপনী সম্পন্ন — শিক্ষাবর্ষ {bn(sp.n ?? '')} এখন চলতি। আগের বছরের ফলাফল, মার্কশিট ও বকেয়া আগের মতোই আছে।</p>}
        {sp.ok === 'undone' && <p className="alert ok">ফিরিয়ে নেওয়া হয়েছে — সবাই আগের শ্রেণি ও রোলে, আগের শিক্ষাবর্ষ চলতি।{Number(sp.k) > 0 ? ` টাকা জমা হওয়া ${bn(Number(sp.k))}টি সেশন ফির ইনভয়েস রেখে দেওয়া হয়েছে।` : ''}</p>}
        {!p.owner && <p className="alert">বর্ষ সমাপনী শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান চালাতে পারেন। আপনি তালিকা দেখতে পারবেন।</p>}

        {last && (
          <div className="card">
            <h2>সবশেষ বর্ষ সমাপনী</h2>
            <p>শিক্ষাবর্ষ <b>{bn(last.toYearName)}</b> শুরু হয়েছে {bnDate(last.createdAt.toISOString().slice(0, 10))} — উন্নীত {bn(last.summary.promoted)} জন,
              একই শ্রেণিতে {bn(last.summary.retained)} জন, পাস করে বিদায় {bn(last.summary.graduated)} জন, ছেড়ে গেছে {bn(last.summary.left)} জন
              {last.summary.sessionFee ? `, সেশন ফির ইনভয়েস ${bn(last.summary.feeInvoices)}টি` : ''}।</p>
            {blocker
              ? <p className="sm mute">ফিরিয়ে নেওয়া যাবে না — {blocker}। দরকার হলে শিক্ষার্থীর সম্পাদনা পাতা থেকে একজন একজন করে শ্রেণি বদলান।</p>
              : p.owner && (
                <form action={undoYear.bind(null, slug, last.id)} className="row">
                  <label className="sm"><input type="checkbox" name="confirm" /> আমি নিশ্চিত — সবাইকে আগের শ্রেণি-রোলে ফেরাও</label>
                  <SubmitButton className="btn s">ফিরিয়ে নিন</SubmitButton>
                </form>
              )}
            <p className="sm mute">নতুন বছরে পরীক্ষা তৈরি বা নতুন ভর্তি হওয়ার আগ পর্যন্তই ফিরিয়ে নেওয়া যায়। যে সেশন ফিতে টাকা জমা হয়নি সেগুলো মুছে যায়।</p>
          </div>
        )}

        {!cur ? <p className="alert bad">চলতি শিক্ষাবর্ষ সেট করা নেই।</p> : !stu.length ? <p className="empty">এই শিক্ষাবর্ষে কোনো সক্রিয় শিক্ষার্থী নেই।</p> : <>
          <div className="card">
            <h2>১. ফলাফলের ভিত্তি (ঐচ্ছিক)</h2>
            <p className="sm mute">বাছাই করলে উত্তীর্ণরা "উন্নীত" আর অনুত্তীর্ণরা "একই শ্রেণিতে" হিসেবে, আর শ্রেণির মেধাক্রম আগে থেকে বসে যাবে। পরে প্রত্যেকেরটা হাতে বদলানো যায়। ফল খাতায় হলে এটা বাদ দিয়ে নিচের তালিকায় মেধাক্রম হাতে লিখুন।</p>
            <form className="row" action={here}>
              <label className="lb">ফলাফল<select name="src" defaultValue={src}>
                <option value="">কোনো ফল নয় — সবাই উন্নীত হিসেবে আসবে</option>
                {sources.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select></label>
              <button className="btn">দেখুন</button>
            </form>
            {!sources.length && <p className="sm mute">এই শিক্ষাবর্ষে ফলাফল কেন্দ্রে কোনো পরীক্ষা বা সম্মিলিত ফল নেই।</p>}
          </div>

          <form action={closeYear.bind(null, slug)}>
            <input type="hidden" name="src" value={src} />
            <div className="card">
              <h2>২. নতুন শিক্ষাবর্ষ</h2>
              <div className="fg">
                <label>নাম *<input name="yearName" required defaultValue={nextYearName(cur.name)} placeholder="যেমন ২০২৭" /></label>
                <label>শুরু *<input name="start" type="date" required defaultValue={start} /></label>
                <label>শেষ *<input name="end" type="date" required defaultValue={start ? addYear(start) : ''} /></label>
                <label>নতুন রোল<select name="rollMode" defaultValue={src ? 'merit' : 'old'}>
                  <option value="merit">মেধাক্রম অনুযায়ী (নিচের "মেধাক্রম" ঘর)</option>
                  <option value="old">আগের রোলের ক্রমে</option>
                </select></label>
              </div>
              <label className="sm" style={{ display: 'block', marginTop: 12 }}>
                <input type="checkbox" name="sessionFee" /> নতুন শ্রেণি অনুযায়ী <b>ভর্তি / সেশন ফি</b>র ইনভয়েস সবার জন্য একসাথে বসাও (শ্রেণির "ভর্তি ফি" যত, একাডেমিক সেটআপে যা লেখা)
              </label>
              <p className="sm mute">"মেধাক্রম অনুযায়ী" বাছাই করলে নিচের তালিকার "মেধাক্রম" ঘরের সংখ্যা ধরে রোল বসে। ফলাফল বাছাই করলে সংখ্যাগুলো ফল থেকে আগেই বসে থাকে; খাতায় ফল হলে হাতে ১, ২, ৩… লিখুন (বাংলা বা ইংরেজি অঙ্ক)। ঘর ফাঁকা থাকলে সে উন্নীতদের শেষে, একই সংখ্যা হলে আগের রোলের ক্রমে।</p>
              <p className="sm mute">প্রতিটি নতুন শাখায় রোল ১ থেকে: আগে উন্নীতরা, তারপর যারা একই শ্রেণিতে থেকে গেল। শাখা একই নামের হয় (ক → ক); নতুন শ্রেণিতে সেই নামের শাখা না থাকলে প্রথম শাখায়।</p>
            </div>

            <div className="card">
              <h2>৩. শ্রেণি ধরে সিদ্ধান্ত</h2>
              <p className="sm mute">এখন: উন্নীত {bn(count.promote)} জন, একই শ্রেণিতে {bn(count.retain)} জন। "পরের শ্রেণি" যদি "পাস করে বিদায়" হয়, তাহলে "উন্নীত" মানে বিদায় (প্রাক্তন শিক্ষার্থী)।</p>
              {groups.map(({ c, list }) => {
                const t = defaultTarget(cls, c, off, p.cfg.promoteMap);
                return (
                  <details key={c.id} open={groups.length <= 4} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{c.name} · {bn(list.length)} জন{off.has(c.id) ? ' · নিষ্ক্রিয়' : ''}</summary>
                    <label className="lb" style={{ margin: '10px 0', maxWidth: 360 }}>পরের শ্রেণি
                      <select name={`t_${c.id}`} defaultValue={t}>
                        {cls.filter((x) => !off.has(x.id) || x.id === c.id || x.id === t).map((x) => (
                          <option key={x.id} value={x.id}>{x.id === c.id ? `${x.name} (একই শ্রেণিতেই থাকবে)` : x.name}</option>
                        ))}
                        <option value={GRADUATE}>পাস করে বিদায় (শেষ শ্রেণি)</option>
                      </select>
                    </label>
                    <div className="scroll"><table className="tbl">
                      <thead><tr><th>শাখা</th><th>রোল</th><th>নাম</th><th>ফল</th><th>মেধাক্রম</th><th>সিদ্ধান্ত</th></tr></thead>
                      <tbody>
                        {list.map((s) => {
                          const g = sug.get(s.id);
                          return (
                            <tr key={s.id}>
                              <td>{secName.get(s.sectionId) ?? ''}</td><td>{bn(s.roll)}</td><td>{s.name}</td>
                              <td className={g?.p === 'detained' ? 'bad' : ''}>{g ? PROMOTION_LABEL[g.p as keyof typeof PROMOTION_LABEL] : '—'}</td>
                              <td><input name={`m_${s.id}`} defaultValue={g?.merit ? String(g.merit) : ''} inputMode="numeric" placeholder="—" aria-label={`${s.name}-এর মেধাক্রম`} style={{ width: 70 }} /></td>
                              <td><select name={`a_${s.id}`} defaultValue={defaultAction(s.id)}>
                                {(Object.keys(ACTION_LABEL) as PAction[]).map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
                              </select></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table></div>
                  </details>
                );
              })}
            </div>

            <div className="card">
              <h2>৪. চূড়ান্ত করুন</h2>
              <ul className="sm">
                <li>আগের বছরের শ্রেণি, শাখা ও রোল স্থায়ীভাবে রেকর্ডে থাকবে — পুরোনো ফলাফল, মার্কশিট ও টেবুলেশন সেই অনুযায়ীই দেখাবে।</li>
                <li>আগের বছরের পরীক্ষায় এরপর আর নম্বর বা নিয়ম বদলানো যাবে না, শুধু দেখা ও প্রিন্ট।</li>
                <li>বকেয়া, রসিদ ও আদায় যেমন আছে তেমন থাকবে; নতুন মাসের বেতন নতুন শ্রেণির হারে বসবে।</li>
                <li>শিক্ষার্থীর আইডি বদলাবে না। নতুন ভর্তি এরপর নতুন শিক্ষাবর্ষে হবে।</li>
              </ul>
              {p.owner ? (
                <div className="row">
                  <label className="sm"><input type="checkbox" name="confirm" required /> আমি নিশ্চিত — তালিকা দেখে নিয়েছি</label>
                  <SubmitButton className="btn p">বর্ষ সমাপনী করুন</SubmitButton>
                </div>
              ) : <p className="alert">শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান চূড়ান্ত করতে পারেন।</p>}
            </div>
          </form>
        </>}
      </main>
    </>
  );
}
