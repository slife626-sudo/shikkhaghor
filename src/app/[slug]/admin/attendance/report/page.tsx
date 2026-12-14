import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { attendance, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { allowedSections, daysOfMonth, isFriday } from '@/lib/attendance';
import { bn, MONTHS, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata = { title: 'মাসিক হাজিরা রিপোর্ট' };

const CELL = { P: ['উ', 'var(--ok)'], A: ['অ', 'var(--bad)'], L: ['দে', 'var(--warn)'] } as const;

export default async function AttendanceReport({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; m?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const P = term(ctx.inst.type, ctx.inst.site).program;
  const secs = await allowedSections(ctx);
  const today = todayBD();
  const base = `${instBase(slug)}/admin/attendance`;
  if (!secs.length) return <main className="page"><p className="alert">কোনো শাখা বরাদ্দ নেই।</p></main>;

  const sec = secs.find((s) => s.id === sp.s) ?? secs[0];
  const ym = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const days = daysOfMonth(ym).filter((d) => d <= today);

  const list = await db.query.students.findMany({
    where: and(eq(students.institutionId, ctx.inst.id), eq(students.sectionId, sec.id), eq(students.status, 'active')),
    orderBy: asc(students.roll),
  });
  const recs = list.length && days.length
    ? await db.select().from(attendance).where(and(inArray(attendance.studentId, list.map((s) => s.id)), gte(attendance.date, days[0]), lte(attendance.date, days.at(-1)!)))
    : [];
  const map = new Map(recs.map((r) => [`${r.studentId}|${r.date}`, r.status]));
  const workDays = days.filter((d) => recs.some((r) => r.date === d)); // যেদিন হাজিরা নেওয়া হয়েছে

  const rows = list.map((s) => {
    const v = workDays.map((d) => map.get(`${s.id}|${d}`)).filter(Boolean);
    const present = v.filter((x) => x !== 'A').length;
    return { s, present, absent: v.length - present, pct: v.length ? Math.round((present * 100) / v.length) : null };
  });
  const avg = rows.filter((r) => r.pct != null);
  const [y, m] = ym.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;

  return (
    <>
      <PageHead title="মাসিক হাজিরা রিপোর্ট" sub={`${sec.label} · ${MONTHS[m - 1]} ${bn(y)}`}>
        <Link className="btn" href={`${base}?s=${sec.id}`}>← হাজিরা খাতা</Link><PrintButton />
      </PageHead>
      <main className="page">
        <form className="card row noprint" action={`${base}/report`}>
          <label className="lb">{P} ও শাখা<select name="s" defaultValue={sec.id}>{secs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label className="lb">মাস<input name="m" type="month" max={today.slice(0, 7)} defaultValue={ym} /></label>
          <button className="btn">দেখুন</button>
          <Link className="btn" href={`${base}/report?s=${sec.id}&m=${prev}`}>← আগের মাস</Link>
          {next <= today.slice(0, 7) && <Link className="btn" href={`${base}/report?s=${sec.id}&m=${next}`}>পরের মাস →</Link>}
        </form>

        <div className="tiles">
          <div className="tile hi"><span>হাজিরা নেওয়া হয়েছে</span><b>{bn(workDays.length)} দিন</b><span>{MONTHS[m - 1]} মাসে</span></div>
          <div className="tile"><span>গড় উপস্থিতি</span><b>{avg.length ? bn(Math.round(avg.reduce((a, r) => a + r.pct!, 0) / avg.length)) + '%' : '—'}</b></div>
          <div className="tile"><span>৭৫%-এর নিচে</span><b className="bad">{bn(avg.filter((r) => r.pct! < 75).length)} জন</b><span>অভিভাবকের সাথে কথা বলা দরকার</span></div>
        </div>

        <div className="card scroll">
          {list.length ? (
            <table style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th>রোল</th><th>নাম</th>
                  {days.map((d) => <th key={d} style={{ textAlign: 'center', padding: '6px 2px', color: isFriday(d) ? 'var(--bad)' : undefined }}>{bn(+d.slice(8))}</th>)}
                  <th className="r">উপস্থিত</th><th className="r">অনুপস্থিত</th><th className="r">হার</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, present, absent, pct }) => (
                  <tr key={s.id}>
                    <td>{bn(s.roll)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{s.name}</td>
                    {days.map((d) => {
                      const st = map.get(`${s.id}|${d}`);
                      return <td key={d} style={{ textAlign: 'center', padding: '6px 2px', fontWeight: 600, color: st ? CELL[st][1] : 'var(--line)' }}>{st ? CELL[st][0] : '·'}</td>;
                    })}
                    <td className="r">{bn(present)}</td>
                    <td className="r">{bn(absent)}</td>
                    <td className={'r ' + (pct != null && pct < 75 ? 'bad' : '')}><b>{pct == null ? '—' : `${bn(pct)}%`}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">এই শাখায় কোনো শিক্ষার্থী নেই।</p>}
        </div>
        <p className="sm mute">উ = উপস্থিত, অ = অনুপস্থিত, দে = দেরিতে, · = হাজিরা নেওয়া হয়নি। লাল তারিখ শুক্রবার।</p>
      </main>
    </>
  );
}
