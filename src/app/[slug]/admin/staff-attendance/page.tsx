import { and, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { saLeaves, saLogs, saSites } from '@/db/schema-staff';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { PageHead } from '@/components/PageHead';
import { StaffAttNav } from '@/components/StaffAttNav';
import { getConfig } from '@/lib/config';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { activeMembers, holidaysBetween, leavesBetween, shiftOf } from '@/lib/staff-att';
import { bdParts, DAY_LABEL, dayStatus, minText, type DayCode } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import './staff-att.css';

export const metadata = { title: 'কর্মচারী হাজিরা' };
export const dynamic = 'force-dynamic';

export default async function StaffAttToday({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ d?: string; site?: string; f?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  const cfg = getConfig(inst.site, inst.type);
  const now = new Date();
  const today = bdParts(now).date;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') && sp.d! <= today ? sp.d! : today;

  const [members, sites, logs, hol, lv, [{ pending }]] = await Promise.all([
    activeMembers(inst),
    db.select().from(saSites).where(eq(saSites.institutionId, inst.id)),
    db.select().from(saLogs).where(and(eq(saLogs.institutionId, inst.id), eq(saLogs.date, date))),
    holidaysBetween(inst, date, date),
    leavesBetween(inst, null, date, date, cfg.staffAtt.leaveTypes),
    db.select({ pending: sql<number>`count(*)`.mapWith(Number) }).from(saLeaves).where(and(eq(saLeaves.institutionId, inst.id), eq(saLeaves.status, 'pending'))),
  ]);
  const shifts = new Map<string, Awaited<ReturnType<typeof shiftOf>>>();
  for (const m of members) if (!shifts.has(m.shiftId ?? '')) shifts.set(m.shiftId ?? '', await shiftOf(m));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const rows = members.filter((m) => !sp.site || m.siteId === sp.site).map((m) => {
    const l = logs.find((x) => x.memberId === m.id);
    const st = dayStatus({ date, now, shift: shifts.get(m.shiftId ?? '')!, inAt: l?.inAt, outAt: l?.outAt, holiday: hol.get(date), leave: lv.get(m.id)?.get(date), joinDate: m.joinDate, leaveDate: m.leaveDate });
    return { m, l, st };
  }).filter((r) => r.st.code !== '-');
  const count = (c: DayCode[]) => rows.filter((r) => c.includes(r.st.code)).length;
  const order: Record<string, number> = { A: 0, '?': 1, L: 2, P: 3, LV: 4, H: 5, W: 6 };
  const f = sp.f ?? '';
  const shown = rows.filter((r) => !f || (f === 'in' ? ['P', 'L'].includes(r.st.code) : r.st.code === f)).sort((a, b) => (order[a.st.code] ?? 9) - (order[b.st.code] ?? 9) || a.m.code.localeCompare(b.m.code, 'en', { numeric: true }));
  const q = (patch: Record<string, string>) => {
    const u = new URLSearchParams({ ...(date !== today ? { d: date } : {}), ...(sp.site ? { site: sp.site } : {}), ...(f ? { f } : {}), ...patch });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `${base}?${u}`;
  };
  const checkinUrl = `${instBase(slug)}/checkin`;

  return (
    <>
      <PageHead title="কর্মচারী হাজিরা" sub={`${bnDate(date)}${date === today ? ' · আজ' : ''}`}>
        <a className="btn" href={checkinUrl} target="_blank">মোবাইলের হাজিরা পাতা ↗</a>
      </PageHead>
      <main className="page">
        <StaffAttNav base={base} active="" pending={pending} />
        {!members.length && (
          <div className="card sa-start">
            <h2>শুরু করতে তিনটি ধাপ</h2>
            <ol>
              <li><Link href={`${base}/setup`}>লোকেশন ও শিফট</Link> পাতায় প্রতিষ্ঠানের লোকেশন (ক্যাম্পাসে দাঁড়িয়ে "আমার এখনকার লোকেশন" চাপুন) আর শিফট যোগ করুন।</li>
              <li><Link href={`${base}/members`}>কর্মী</Link> পাতায় কর্মীদের যোগ করুন — প্রত্যেকের কোড ও PIN থাকবে। লগইন থাকা শিক্ষকদের একবারে আনা যায়।</li>
              <li>কর্মীদের মোবাইলে <b>{checkinUrl || '/checkin'}</b> লিংকটা দিন। প্রথমবার কোড ও PIN দিলেই হবে; এরপর লোকেশনে গিয়ে "চেক-ইন" / "চেক-আউট"।</li>
            </ol>
          </div>
        )}

        <form className="row noprint" action={base} style={{ alignItems: 'end' }}>
          <label className="lb">তারিখ<input type="date" name="d" defaultValue={date} max={today} /></label>
          {sites.length > 1 && (
            <label className="lb">লোকেশন<AutoSubmitSelect name="site" defaultValue={sp.site ?? ''}><option value="">সব লোকেশন</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</AutoSubmitSelect></label>
          )}
          <button className="btn">দেখুন</button>
          {date !== today && <Link className="btn" href={base}>আজ</Link>}
        </form>

        <div className="sa-tiles">
          <Link href={q({ f: '' })} className={!f ? 'on' : ''}><span>মোট</span><b>{bn(rows.length)}</b></Link>
          <Link href={q({ f: 'in' })} className={`ok${f === 'in' ? ' on' : ''}`}><span>উপস্থিত</span><b>{bn(count(['P', 'L']))}</b></Link>
          <Link href={q({ f: 'L' })} className={`warn${f === 'L' ? ' on' : ''}`}><span>দেরিতে</span><b>{bn(count(['L']))}</b></Link>
          <Link href={q({ f: date === today ? '?' : 'A' })} className={`bad${f === '?' || f === 'A' ? ' on' : ''}`}><span>{date === today ? 'এখনো আসেননি / অনুপস্থিত' : 'অনুপস্থিত'}</span><b>{bn(count(['?', 'A']))}</b></Link>
          <Link href={q({ f: 'LV' })} className={`lv${f === 'LV' ? ' on' : ''}`}><span>ছুটিতে</span><b>{bn(count(['LV']))}</b></Link>
        </div>
        {hol.get(date) && <p className="alert">আজ ছুটির দিন: {hol.get(date)}</p>}

        <div className="card">
          <div className="scroll">
            <table className="sa-table">
              <thead><tr><th>কর্মী</th><th>অবস্থা</th><th>চেক-ইন</th><th>চেক-আউট</th><th>কাজের সময়</th><th className="noprint"></th></tr></thead>
              <tbody>
                {shown.map(({ m, l, st }) => (
                  <tr key={m.id}>
                    <td><b>{m.name}</b><br /><small className="mute">{bn(m.code)}{m.designation ? ` · ${m.designation}` : ''}{m.siteId && sites.length > 1 ? ` · ${siteName.get(m.siteId)}` : ''}</small></td>
                    <td><span className={`sa-tag ${st.code}`}>{DAY_LABEL[st.code]}</span>{st.note && <small className="mute"> {st.note}</small>}</td>
                    <td>
                      {st.inTime ? <>{bn(st.inTime)}{st.lateMin > 0 && <small className="sa-late"> +{minText(st.lateMin)}</small>}</> : '—'}
                      {l?.inLat != null && <><br /><a className="sm" href={`https://maps.google.com/?q=${l.inLat},${l.inLng}`} target="_blank" rel="noreferrer">📍 {bn(l.inDist ?? 0)} মি</a></>}
                    </td>
                    <td>
                      {st.outTime ? bn(st.outTime) : st.missingOut ? <span className="sa-late">দেননি</span> : '—'}
                      {l?.outLat != null && <><br /><a className="sm" href={`https://maps.google.com/?q=${l.outLat},${l.outLng}`} target="_blank" rel="noreferrer">📍 {bn(l.outDist ?? 0)} মি</a></>}
                    </td>
                    <td>{st.workMin ? minText(st.workMin) : '—'}{l?.source === 'manual' && <><br /><small className="mute" title={l.note ?? ''}>✎ সংশোধিত</small></>}</td>
                    <td className="noprint"><Link className="btn s" href={`${base}/day?m=${m.id}&d=${date}`}>সংশোধন</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!shown.length && <p className="empty">{members.length ? 'এই তালিকায় কেউ নেই।' : 'এখনো কোনো কর্মী যোগ করা হয়নি।'}</p>}
        </div>
      </main>
    </>
  );
}
