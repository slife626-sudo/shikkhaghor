import { and, eq, gte, lte } from 'drizzle-orm';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { saLogs } from '@/db/schema-staff';
import { CheckinPunch } from '@/components/CheckinPunch';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { isMissingTable } from '@/lib/db-ready';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { palette } from '@/lib/site';
import { currentMember, holidaysBetween, leaveBalance, leavesBetween, todayFor } from '@/lib/staff-att';
import { DAY_LABEL, dayStatus, datesBetween, minText, summarize, WEEKDAYS } from '@/lib/staff-att-engine';
import { getInstitution } from '@/lib/tenant';
import { applyLeave, cancelLeave, punchAction, staffLogin, staffLogout } from './actions';
import './checkin.css';

export const metadata: Metadata = { title: 'কর্মচারী হাজিরা', robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f6b4f' };
export const dynamic = 'force-dynamic';

const LS: Record<string, [string, string]> = { pending: ['অপেক্ষমাণ', 'wait'], approved: ['অনুমোদিত', 'ok'], rejected: ['বাতিল', 'bad'] };

export default async function CheckinPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string; le?: string; lok?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const cfg = getConfig(inst.site, inst.type);
  const p = palette(inst.site.color);
  const style = { ['--acc' as string]: p.acc, ['--acc-d' as string]: p.dark, ['--acc-s' as string]: p.soft };
  const Head = () => (
    <header className="ck-top">
      <span className="logo">{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name[0]}</span>
      <div><b>{inst.name}</b><small>কর্মচারী হাজিরা</small></div>
    </header>
  );

  if (!cfg.modules.staffAttendance) {
    return <div className="ck" style={style}><Head /><main className="ck-main"><div className="ck-card"><h2>হাজিরা বন্ধ আছে</h2><p>এই প্রতিষ্ঠানে মোবাইলে হাজিরা চালু করা নেই।</p></div></main></div>;
  }

  let who: Awaited<ReturnType<typeof currentMember>> = null;
  try {
    who = await currentMember(inst);
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    return <div className="ck" style={style}><Head /><main className="ck-main"><div className="ck-card"><h2>এখনো চালু হয়নি</h2><p>অফিস থেকে হাজিরা ব্যবস্থা চালু করা হলে এখানে হাজিরা দিতে পারবেন।</p></div></main></div>;
  }

  if (!who) {
    return (
      <div className="ck" style={style}>
        <Head />
        <main className="ck-main">
          <form action={staffLogin.bind(null, slug)} className="ck-card ck-login">
            <h2>হাজিরার জন্য লগইন</h2>
            <p className="mute">অফিস থেকে দেওয়া কর্মী-কোড ও PIN দিন। প্রথমবার দিলেই হবে — এরপর এই মোবাইল মনে রাখবে।</p>
            {sp.e && <p className="ck-msg bad">{sp.e}</p>}
            <label>কর্মী-কোড<input name="code" inputMode="numeric" autoComplete="username" required placeholder="যেমন ১০৫" /></label>
            <label>PIN<input name="pin" type="password" inputMode="numeric" autoComplete="current-password" required placeholder="••••" /></label>
            <SubmitButton className="ck-big">প্রবেশ করুন</SubmitButton>
            <p className="mute sm">শিক্ষক / কর্মকর্তা হলে <Link href={`/login?next=${instBase(slug)}/checkin`}>সিস্টেমে লগইন করেও</Link> হাজিরা দিতে পারেন।</p>
          </form>
        </main>
      </div>
    );
  }

  const m = who.m;
  const { today, shift, site, log, st } = await todayFor(inst, m);
  const ym = today.slice(0, 7);
  const from = m.joinDate && m.joinDate > `${ym}-01` ? m.joinDate : `${ym}-01`;
  const [logs, hol, lv, lb] = await Promise.all([
    db.select().from(saLogs).where(and(eq(saLogs.memberId, m.id), gte(saLogs.date, `${ym}-01`), lte(saLogs.date, today))),
    holidaysBetween(inst, `${ym}-01`, today),
    leavesBetween(inst, [m.id], `${ym}-01`, today, cfg.staffAtt.leaveTypes),
    leaveBalance(inst, m, today.slice(0, 4)),
  ]);
  const now = new Date();
  const days = from <= today ? datesBetween(from, today).map((d) => {
    const l = logs.find((x) => x.date === d);
    return { d, ...dayStatus({ date: d, now, shift, inAt: l?.inAt, outAt: l?.outAt, holiday: hol.get(d), leave: lv.get(m.id)?.get(d), joinDate: m.joinDate, leaveDate: m.leaveDate }) };
  }) : [];
  const sum = summarize(days.map((x) => ({ ...x, unpaid: lv.get(m.id)?.get(x.d)?.paid === false })));
  const canIn = !log?.inAt && st.code !== '-';
  const canOut = !!log?.inAt;

  return (
    <div className="ck" style={style}>
      <Head />
      <main className="ck-main">
        <section className="ck-card ck-me">
          <div className="av">{m.name.trim()[0]}</div>
          <div>
            <b>{m.name}</b>
            <small>{[m.designation, `কোড ${bn(m.code)}`].filter(Boolean).join(' · ')}</small>
            <small>শিফট: {shift.name} · {bn(shift.start)}–{bn(shift.end)} · সাপ্তাহিক ছুটি {shift.weeklyOff.map((w) => WEEKDAYS[w]).join(', ') || 'নেই'}</small>
          </div>
        </section>

        <section className="ck-card">
          <div className="ck-day">
            <span>{bnDate(today)} · {WEEKDAYS[new Date(today + 'T00:00:00Z').getUTCDay()]}বার</span>
            <span className={`ck-tag ${st.code}`}>{DAY_LABEL[st.code]}{st.note ? ` — ${st.note}` : ''}</span>
          </div>
          <div className="ck-times">
            <div><small>চেক-ইন</small><b>{st.inTime ? bn(st.inTime) : '—'}</b>{st.lateMin > 0 && <em>{minText(st.lateMin)} দেরি</em>}</div>
            <div><small>চেক-আউট</small><b>{st.outTime ? bn(st.outTime) : '—'}</b>{st.earlyMin > 0 && st.outTime && <em>{minText(st.earlyMin)} আগে</em>}</div>
            <div><small>কাজের সময়</small><b>{st.workMin ? minText(st.workMin) : '—'}</b></div>
          </div>
          <CheckinPunch slug={slug} canIn={canIn} canOut={canOut} act={punchAction}
            site={site ? { name: site.name, lat: site.lat, lng: site.lng, radius: site.radius } : null} />
          {log?.outAt && <p className="mute sm" style={{ textAlign: 'center', margin: '8px 0 0' }}>আবার চেক-আউট দিলে শেষ সময়টাই থাকবে।</p>}
        </section>

        <section className="ck-card">
          <h3>এই মাস</h3>
          <div className="ck-sum">
            <div><b>{bn(sum.present)}</b><small>উপস্থিত</small></div>
            <div className="warn"><b>{bn(sum.late)}</b><small>দেরি</small></div>
            <div className="bad"><b>{bn(sum.absent)}</b><small>অনুপস্থিত</small></div>
            <div><b>{bn(sum.leave)}</b><small>ছুটি</small></div>
          </div>
          {sum.lateMin > 0 && <p className="mute sm">মোট দেরি {minText(sum.lateMin)}</p>}
          <ul className="ck-days">
            {days.slice(-7).reverse().map((x) => (
              <li key={x.d}>
                <span>{bn(x.d.slice(8))} · {WEEKDAYS[new Date(x.d + 'T00:00:00Z').getUTCDay()]}</span>
                <span className={`ck-tag ${x.code}`}>{DAY_LABEL[x.code]}</span>
                <span className="t">{x.inTime ? bn(x.inTime) : ''}{x.outTime ? `–${bn(x.outTime)}` : x.missingOut ? ' · OUT নেই' : ''}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="ck-card" id="leave">
          <h3>ছুটি — {bn(today.slice(0, 4))}</h3>
          {sp.lok && <p className="ck-msg ok">{sp.lok}</p>}
          {sp.le && <p className="ck-msg bad">{sp.le}</p>}
          <div className="ck-bal">
            {lb.bal.map((b) => (
              <div key={b.name}><b>{b.name}</b><small>{b.days == null ? `ব্যবহৃত ${bn(b.used)} দিন` : `বাকি ${bn(b.left ?? 0)} / ${bn(b.days)} দিন`}{b.pending ? ` · অপেক্ষমাণ ${bn(b.pending)}` : ''}{b.paid ? '' : ' · বিনা বেতনে'}</small></div>
            ))}
          </div>
          {cfg.staffAtt.selfLeave && (
            <details className="ck-apply">
              <summary>+ ছুটির আবেদন করুন</summary>
              <form action={applyLeave.bind(null, slug)}>
                <label>ছুটির ধরন<select name="type">{cfg.staffAtt.leaveTypes.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
                <div className="two">
                  <label>থেকে<input type="date" name="from" required min={today} /></label>
                  <label>পর্যন্ত<input type="date" name="to" min={today} /></label>
                </div>
                <label>কারণ<textarea name="reason" rows={2} maxLength={300} placeholder="সংক্ষেপে লিখুন" /></label>
                <SubmitButton className="ck-big">আবেদন জমা দিন</SubmitButton>
              </form>
            </details>
          )}
          {lb.rows.length > 0 && (
            <ul className="ck-apps">
              {lb.rows.slice(0, 8).map((l) => (
                <li key={l.id}>
                  <div><b>{l.type}</b> <span className={`ck-tag ${LS[l.status]?.[1] ?? ''}`}>{LS[l.status]?.[0] ?? l.status}</span></div>
                  <small>{bnDate(l.from)}{l.to !== l.from ? ` – ${bnDate(l.to)}` : ''}{l.reason ? ` · ${l.reason}` : ''}{l.note ? ` · অফিস: ${l.note}` : ''}</small>
                  {l.status === 'pending' && <form action={cancelLeave.bind(null, slug, l.id)}><button className="ck-link">আবেদন বাতিল</button></form>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="ck-foot">
          {who.via === 'device'
            ? <form action={staffLogout.bind(null, slug)}><button className="ck-link">এই মোবাইল থেকে বের হন</button></form>
            : <Link href={`${instBase(slug)}/admin`}>← অ্যাডমিন প্যানেল</Link>}
          <span>সময় সার্ভারের ঘড়ি অনুযায়ী · লোকেশন শুধু হাজিরার সময় নেওয়া হয়</span>
        </footer>
      </main>
    </div>
  );
}
