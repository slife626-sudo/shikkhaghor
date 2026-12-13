import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { StaffAttNav } from '@/components/StaffAttNav';
import { bn, MONTHS } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { monthRegister } from '@/lib/staff-att-month';
import { bdParts, minText, weekdayOf, WEEKDAYS } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import '../staff-att.css';

export const metadata = { title: 'মাসিক হাজিরা রেজিস্টার' };
export const dynamic = 'force-dynamic';

const SHORT: Record<string, string> = { P: 'P', L: 'L', A: 'A', LV: 'ছু', H: 'হ', W: 'সা', '?': '·', '-': '' };

export default async function Register({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  const thisMonth = bdParts(new Date()).date.slice(0, 7);
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? '') ? sp.m! : thisMonth;
  const { dates, rows } = await monthRegister(inst, ym);
  const [y, mo] = ym.split('-').map(Number);
  const shift = (d: number) => { const t = new Date(Date.UTC(y, mo - 1 + d, 1)); return t.toISOString().slice(0, 7); };

  return (
    <>
      <PageHead title="মাসিক হাজিরা রেজিস্টার" sub={`${MONTHS[mo - 1]} ${bn(y)}`}>
        <a className="btn" href={`${base}/export?m=${ym}`}>⬇ CSV (সারাংশ)</a>
        <a className="btn" href={`${base}/export?m=${ym}&t=detail`}>⬇ CSV (দৈনিক)</a>
        <PrintButton />
      </PageHead>
      <main className="page">
        <StaffAttNav base={base} active="/register" />
        <div className="row noprint" style={{ alignItems: 'center' }}>
          <Link className="btn s" href={`${base}/register?m=${shift(-1)}`} style={{ flex: 'none' }}>← আগের মাস</Link>
          <form action={`${base}/register`} className="row" style={{ flex: 'none' }}><input type="month" name="m" defaultValue={ym} max={thisMonth} /><button className="btn s">দেখুন</button></form>
          {ym < thisMonth && <Link className="btn s" href={`${base}/register?m=${shift(1)}`} style={{ flex: 'none' }}>পরের মাস →</Link>}
        </div>
        <div className="sa-legend">
          <span><b>P</b>উপস্থিত</span><span><b style={{ color: '#b45309' }}>L</b>দেরিতে</span><span><b style={{ color: '#b3261e' }}>A</b>অনুপস্থিত</span>
          <span><b>ছু</b>ছুটি</span><span><b>হ</b>ছুটির দিন</span><span><b>সা</b>সাপ্তাহিক ছুটি</span><span>ঘরে চাপ দিলে সেই দিনের হাজিরা সংশোধন করা যায়</span>
        </div>
        <div className="card">
          <div className="scroll">
            <table className="sa-reg">
              <thead>
                <tr>
                  <th className="n">কর্মী</th>
                  {dates.map((d) => <th key={d} className={rows[0]?.shift.weeklyOff.includes(weekdayOf(d)) ? 'off' : ''}>{bn(Number(d.slice(8)))}<br /><small>{WEEKDAYS[weekdayOf(d)].slice(0, 1)}</small></th>)}
                  <th>উপ.</th><th>দেরি</th><th>অনু.</th><th>ছুটি</th><th>মোট দেরি</th><th>কাজের সময়</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ m, days, sum }) => (
                  <tr key={m.id}>
                    <td className="n"><b>{m.name}</b><br /><small className="mute">{bn(m.code)}{m.designation ? ` · ${m.designation}` : ''}</small></td>
                    {days.map((x) => (
                      <td key={x.d} className={x.code === '-' ? 'x' : x.code} title={[x.inTime && `IN ${x.inTime}`, x.outTime && `OUT ${x.outTime}`, x.note, x.manual && 'সংশোধিত'].filter(Boolean).join(' · ')}>
                        <Link href={`${base}/day?m=${m.id}&d=${x.d}`}>{SHORT[x.code]}{x.manual ? '*' : ''}</Link>
                      </td>
                    ))}
                    <td className="tot">{bn(sum.present)}</td><td className="tot">{bn(sum.late)}</td><td className="tot">{bn(sum.absent)}</td><td className="tot">{bn(sum.leave)}</td>
                    <td className="tot">{sum.lateMin ? minText(sum.lateMin) : '—'}</td><td className="tot">{sum.workMin ? minText(sum.workMin) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && <p className="empty">কোনো সক্রিয় কর্মী নেই।</p>}
          <p className="sm mute">* = অফিস থেকে সংশোধিত। "উপ." = উপস্থিত (দেরিসহ)। বিনা বেতনের ছুটি CSV-তে আলাদা কলামে আছে।</p>
        </div>
      </main>
    </>
  );
}
