import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { users } from '@/db/schema';
import { saLogs, saMembers } from '@/db/schema-staff';
import { PageHead } from '@/components/PageHead';
import { StaffAttNav } from '@/components/StaffAttNav';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { holidaysBetween, leavesBetween, shiftOf } from '@/lib/staff-att';
import { bdParts, DAY_LABEL, dayStatus, minText } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import { clearDay, saveDay } from '../actions';
import '../staff-att.css';

export const metadata = { title: 'হাজিরা সংশোধন' };

export default async function DayEdit({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; d?: string; ok?: string; e?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  if (!/^[0-9a-f-]{36}$/.test(sp.m ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '')) notFound();
  const date = sp.d!;
  const [m] = await db.select().from(saMembers).where(and(eq(saMembers.id, sp.m!), eq(saMembers.institutionId, inst.id))).limit(1);
  if (!m) notFound();
  const [row] = await db.select({ l: saLogs, by: users.name }).from(saLogs).leftJoin(users, eq(users.id, saLogs.editedBy)).where(and(eq(saLogs.memberId, m.id), eq(saLogs.date, date))).limit(1);
  const l = row?.l;
  const shift = await shiftOf(m);
  const [hol, lv] = await Promise.all([holidaysBetween(inst, date, date), leavesBetween(inst, [m.id], date, date, getConfig(inst.site, inst.type).staffAtt.leaveTypes)]);
  const st = dayStatus({ date, now: new Date(), shift, inAt: l?.inAt, outAt: l?.outAt, holiday: hol.get(date), leave: lv.get(m.id)?.get(date), joinDate: m.joinDate, leaveDate: m.leaveDate });
  const t = (x?: Date | null) => (x ? bdParts(x).time : '');

  return (
    <>
      <PageHead title="হাজিরা সংশোধন" sub={`${m.name} · ${bnDate(date)}`}>
        <Link className="btn" href={`${base}/register?m=${date.slice(0, 7)}`}>← রেজিস্টার</Link>
      </PageHead>
      <main className="page">
        <StaffAttNav base={base} active="" />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card">
          <p style={{ marginTop: 0 }}>
            অবস্থা: <span className={`sa-tag ${st.code}`}>{DAY_LABEL[st.code]}</span>{st.note && ` — ${st.note}`}
            {st.lateMin > 0 && <> · দেরি {minText(st.lateMin)}</>}{st.workMin > 0 && <> · কাজ {minText(st.workMin)}</>}
            <br /><small className="mute">শিফট {shift.name}: {bn(shift.start)}–{bn(shift.end)}, ছাড় {bn(shift.graceMin)} মিনিট</small>
          </p>
          {l && (
            <p className="sm mute">
              {l.source === 'manual' ? <>শেষ সংশোধন: {row?.by ?? 'অ্যাডমিন'} — “{l.note}”</> : <>মোবাইল থেকে: চেক-ইন {l.inDist != null ? `${bn(l.inDist)} মি দূর থেকে (±${bn(l.inAcc ?? 0)} মি)` : ''}{l.outDist != null ? `, চেক-আউট ${bn(l.outDist)} মি দূর থেকে` : ''}</>}
            </p>
          )}
          <form action={saveDay.bind(null, slug)} style={{ display: 'grid', gap: 10 }}>
            <input type="hidden" name="memberId" value={m.id} /><input type="hidden" name="date" value={date} />
            <div className="fg">
              <label>আসার সময়<input type="time" name="in" defaultValue={t(l?.inAt)} /></label>
              <label>যাওয়ার সময়<input type="time" name="out" defaultValue={t(l?.outAt)} /></label>
              <label>কারণ (আবশ্যক)<input name="note" required maxLength={200} placeholder="যেমন মোবাইল নষ্ট ছিল, অফিসে সরাসরি হাজিরা" /></label>
            </div>
            <div className="row"><SubmitButton>সংশোধন সেভ করুন</SubmitButton></div>
          </form>
          {l && <form action={clearDay.bind(null, slug)} style={{ marginTop: 10 }}><input type="hidden" name="memberId" value={m.id} /><input type="hidden" name="date" value={date} /><button className="btn s d">এই দিনের হাজিরা মুছুন</button></form>}
          <p className="sm mute">সংশোধন করা হাজিরা রেজিস্টারে * চিহ্নে দেখায়, কে কেন বদলেছেন তা এখানে থাকে। ছুটি দিতে চাইলে <Link href={`${base}/leaves`}>ছুটি</Link> পাতা ব্যবহার করুন।</p>
        </div>
      </main>
    </>
  );
}
