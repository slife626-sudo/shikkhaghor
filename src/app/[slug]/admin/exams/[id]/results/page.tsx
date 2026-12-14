import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { classResults } from '@/lib/results';
import { requireMember } from '@/lib/tenant';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'ফলাফল ও টেবুলেশন' };
const GRADES = ['A+', 'A', 'A-', 'B', 'C', 'D', 'F'];

export default async function ResultsPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ c?: string; s?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  if (!cls.length) notFound();
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const secs = await db.query.sections.findMany({ where: eq(sections.classId, c.id), orderBy: asc(sections.name) });
  const sec = secs.find((x) => x.id === sp.s);
  const data = (await classResults(inst.id, ex.id, c.id, sec?.id))!;
  const base = `${instBase(slug)}/admin/exams/${ex.id}`;
  const q = `c=${c.id}${sec ? `&s=${sec.id}` : ''}`;

  const done = data.ranked;
  const pass = done.filter((r) => !r.fail);
  const dist = GRADES.map((g) => [g, done.filter((r) => r.letter === g).length] as const);
  const dm = Math.max(1, ...dist.map((d) => d[1]));
  const sorted = [...data.results].sort((a, b) => (a.merit ?? 1e9) - (b.merit ?? 1e9) || a.student.roll - b.student.roll);

  return (
    <>
      <PageHead title={`ফলাফল — ${ex.name}`} sub={`${c.name}${sec ? ` · শাখা ${sec.name}` : ''} · ${ex.published ? 'প্রকাশিত' : 'খসড়া'}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/exams`}>← পরীক্ষাসমূহ</Link>
        <Link className="btn" href={`${base}/cards?${q}`}>সব রিপোর্ট কার্ড</Link>
        <PrintButton />
      </PageHead>
      <main className="page">
        <form className="card row noprint" action={`${base}/results`}>
          <label className="lb">শ্রেণি<select name="c" defaultValue={c.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="lb">শাখা<select name="s" defaultValue={sec?.id ?? ''}><option value="">সব শাখা</option>{secs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <button className="btn">দেখুন</button>
        </form>

        <div className="g2">
          <div className="tiles">
            <div className="tile hi"><span>পাসের হার</span><b>{done.length ? bn(Math.round((pass.length * 100) / done.length)) : '—'}%</b><span>{bn(pass.length)} / {bn(done.length)} জন</span></div>
            <div className="tile"><span>GPA ৫.০০</span><b>{bn(dist[0][1])} জন</b></div>
            {data.results.length > done.length && <div className="tile"><span>নম্বর অসম্পূর্ণ</span><b className="warn">{bn(data.results.length - done.length)} জন</b></div>}
          </div>
          <div className="card">
            <h2>গ্রেড বণ্টন</h2>
            {dist.map(([g, n]) => (
              <div key={g} style={{ display: 'grid', gridTemplateColumns: '3em minmax(0,1fr) 2.5em', gap: 10, alignItems: 'center', marginBottom: 6 }}>
                <span>{g}</span>
                <div className="progress" style={{ height: 12 }}><i style={{ width: `${(n / dm) * 100}%`, background: g === 'F' ? 'var(--bad)' : undefined }} /></div>
                <b className="r">{bn(n)}</b>
              </div>
            ))}
          </div>
        </div>

        <div className="card scroll">
          <h2>টেবুলেশন শিট</h2>
          {sorted.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>মেধা</th><th>রোল</th><th>নাম</th>{data.subs.map((s) => <th key={s.id}>{s.name}</th>)}<th className="r">মোট</th><th className="r">GPA</th><th className="noprint" /></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.student.id}>
                    <td>{r.merit ? bn(r.merit) : '—'}</td>
                    <td>{bn(r.student.roll)}{!sec && secs.length > 1 ? <small className="mute"> {r.section}</small> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}><b>{r.student.name}</b></td>
                    {r.detail.map((d) => (
                      <td key={d.subjectId} className={d.point === 0 ? 'bad' : ''}>{d.marks == null ? <span className="warn">—</span> : <>{bn(d.marks)} <small className="mute">{d.letter}</small></>}</td>
                    ))}
                    <td className="r">{bn(r.total)}</td>
                    <td className="r"><b className={r.fail ? 'bad' : ''}>{r.gpa == null ? '—' : r.gpa.toFixed(2)}</b></td>
                    <td className="noprint"><Link className="sm" href={`${base}/cards?${q}&st=${r.student.id}`}>কার্ড</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">কোনো শিক্ষার্থী নেই।</p>}
        </div>
      </main>
    </>
  );
}
