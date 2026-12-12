import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { hifzLogs, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { allowedSections } from '@/lib/attendance';
import { bn, bnDate, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveHifz } from './actions';

export const metadata = { title: 'হিফজ বিভাগ' };
const QUALITY = { excellent: 'খুব ভালো', good: 'ভালো', fair: 'মোটামুটি', weak: 'দুর্বল' } as const;

export default async function HifzPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; d?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const secs = await allowedSections(ctx);
  const today = todayBD();
  const base = `${instBase(slug)}/admin/hifz`;
  if (!secs.length) return (<><PageHead title="হিফজ বিভাগ" /><main className="page"><p className="alert">আপনাকে কোনো শাখা বরাদ্দ করা হয়নি।</p></main></>);

  const sec = secs.find((s) => s.id === sp.s) ?? secs.find((s) => s.label.includes('হিফজ')) ?? secs[0];
  const date = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= today ? sp.d : today;
  const list = await db.query.students.findMany({ where: and(eq(students.sectionId, sec.id), eq(students.status, 'active')), orderBy: asc(students.roll) });
  const ids = list.map((s) => s.id);
  const logs = ids.length ? await db.select().from(hifzLogs).where(inArray(hifzLogs.studentId, ids)).orderBy(desc(hifzLogs.date)) : [];
  const todayLog = new Map(logs.filter((l) => l.date === date).map((l) => [l.studentId, l]));
  const latest = new Map<string, typeof logs[number]>();
  logs.forEach((l) => { if (!latest.has(l.studentId)) latest.set(l.studentId, l); });

  return (
    <>
      <PageHead title="হিফজ বিভাগ — দৈনিক সবক" sub={`${sec.label} · ${bnDate(date)}`} />
      <main className="page">
        {sp.ok && <p className="alert ok">{bn(sp.ok)} জনের সবক সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row" action={base}>
          <label className="lb">শ্রেণি ও শাখা<select name="s" defaultValue={sec.id}>{secs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label className="lb">তারিখ<input name="d" type="date" max={today} defaultValue={date} /></label>
          <button className="btn">দেখুন</button>
        </form>

        <form action={saveHifz.bind(null, slug, sec.id, date)} className="card scroll">
          <p className="sm mute" style={{ marginTop: 0 }}>সবক = নতুন পড়া, সাবকি = সাম্প্রতিক পড়ার পুনরাবৃত্তি, আমুখতা = পুরোনো পড়ার পুনরাবৃত্তি। যেমন "পারা ১২, পৃষ্ঠা ৪–৫"। যার ঘর ফাঁকা থাকবে, তার সেদিনের লেখা সেভ হবে না।</p>
          <table style={{ minWidth: 900 }}>
            <thead><tr><th>রোল</th><th>নাম</th><th>সবক</th><th>সাবকি</th><th>আমুখতা</th><th>মোট পারা মুখস্থ</th><th>মান</th></tr></thead>
            <tbody>
              {list.map((s) => {
                const l = todayLog.get(s.id);
                const prev = latest.get(s.id);
                return (
                  <tr key={s.id}>
                    <td>{bn(s.roll)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}><Link href={`${base}/${s.id}`}>{s.name}</Link></td>
                    <td><input name={`sabak_${s.id}`} defaultValue={l?.sabak ?? ''} aria-label="সবক" /></td>
                    <td><input name={`sabqi_${s.id}`} defaultValue={l?.sabqi ?? ''} aria-label="সাবকি" /></td>
                    <td><input name={`amukhta_${s.id}`} defaultValue={l?.amukhta ?? ''} aria-label="আমুখতা" /></td>
                    <td style={{ width: 110 }}><input name={`paras_${s.id}`} type="number" min={0} max={30} defaultValue={l?.parasDone ?? prev?.parasDone ?? 0} aria-label="মোট পারা" /></td>
                    <td style={{ width: 130 }}>
                      <select name={`q_${s.id}`} defaultValue={l?.quality ?? ''} aria-label="মান">
                        <option value="">—</option>{Object.entries(QUALITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && <p className="empty">এই শাখায় কোনো শিক্ষার্থী নেই।</p>}
          {list.length > 0 && <div className="actions"><SubmitButton>সবক সেভ করুন</SubmitButton></div>}
        </form>

        <div className="card">
          <h2>হিফজের অগ্রগতি</h2>
          {list.map((s) => {
            const done = latest.get(s.id)?.parasDone ?? 0;
            return (
              <div key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,12em) minmax(0,1fr) 5em', gap: 10, alignItems: 'center', marginBottom: 6, fontSize: 14 }}>
                <Link href={`${base}/${s.id}`}>{s.name}</Link>
                <div className="progress" style={{ height: 12 }}><i style={{ width: `${(done / 30) * 100}%`, background: done >= 30 ? 'var(--ok)' : undefined }} /></div>
                <b className="r">{bn(done)}/৩০</b>
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}
