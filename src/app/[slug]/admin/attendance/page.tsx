import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { attendance, students } from '@/db/schema';
import { AttendanceSheet } from '@/components/AttendanceSheet';
import { PageHead } from '@/components/PageHead';
import { allowedSections, isFriday } from '@/lib/attendance';
import { bn, bnDate, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getConfig } from '@/lib/config';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { saveAttendance } from './actions';

export const metadata = { title: 'হাজিরা' };

export default async function AttendancePage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; d?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const P = term(ctx.inst.type, ctx.inst.site).program;
  const today = todayBD();
  const secs = await allowedSections(ctx);
  const base = `${instBase(slug)}/admin/attendance`;

  if (!secs.length) {
    return (
      <>
        <PageHead title="হাজিরা" />
        <main className="page"><p className="alert">আপনাকে এখনো কোনো শাখা বরাদ্দ করা হয়নি। অ্যাডমিন "একাডেমিক সেটআপ" পাতা থেকে আপনাকে শ্রেণি শিক্ষক বা বিষয়ের শিক্ষক হিসেবে বসালে এখানে শাখা দেখাবে।</p></main>
      </>
    );
  }

  const sec = secs.find((s) => s.id === sp.s) ?? secs[0];
  const date = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= today ? sp.d : today;
  const monthStart = date.slice(0, 8) + '01';

  const list = await db.query.students.findMany({
    where: and(eq(students.institutionId, ctx.inst.id), eq(students.sectionId, sec.id), eq(students.status, 'active')),
    orderBy: asc(students.roll),
  });
  const ids = list.map((s) => s.id);
  const month = ids.length
    ? await db.select().from(attendance).where(and(inArray(attendance.studentId, ids), gte(attendance.date, monthStart), lte(attendance.date, date)))
    : [];
  const todays = new Map(month.filter((a) => a.date === date).map((a) => [a.studentId, a.status]));
  const pct = (sid: string) => {
    const m = month.filter((a) => a.studentId === sid);
    return m.length ? Math.round((m.filter((a) => a.status !== 'A').length * 100) / m.length) : null;
  };
  const taken = todays.size > 0;
  // শিক্ষক আজ থেকে ৭ দিন পেছনের হাজিরা বদলাতে পারবেন; অ্যাডমিন যেকোনো দিনের
  const oldLimit = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  const readOnly = ctx.role !== 'admin' && date < oldLimit;

  return (
    <>
      <PageHead title="হাজিরা" sub={`${sec.label} · ${bnDate(date)}`}>
        <Link className="btn" href={`${base}/report?s=${sec.id}&m=${date.slice(0, 7)}`}>মাসিক রিপোর্ট</Link>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">হাজিরা সেভ হয়েছে — {bn(sp.ok)} জন অনুপস্থিত।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row" action={base}>
          <label className="lb">{P} ও শাখা
            <select name="s" defaultValue={sec.id}>{secs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
          </label>
          <label className="lb">তারিখ<input name="d" type="date" max={today} defaultValue={date} /></label>
          <button className="btn">দেখুন</button>
        </form>

        {isFriday(date) && <p className="alert">এই দিন শুক্রবার — সাধারণত সাপ্তাহিক ছুটি। তবু হাজিরা নিতে চাইলে নিতে পারেন।</p>}
        {readOnly && <p className="alert">৭ দিনের বেশি পুরোনো হাজিরা শুধু অ্যাডমিন বদলাতে পারেন।</p>}
        {taken && !readOnly && <p className="sm mute">এই দিনের হাজিরা আগেই নেওয়া হয়েছে — বদলে আবার সেভ করলে হালনাগাদ হবে।</p>}

        <div className="card">
          {list.length ? (
            <AttendanceSheet
              key={sec.id + date}
              action={saveAttendance.bind(null, slug, sec.id, date)}
              readOnly={readOnly}
              mobile={getConfig(ctx.inst.site, ctx.inst.type).mobile.adminTabs}
              rows={list.map((s) => ({ id: s.id, roll: s.roll, name: s.name, status: todays.get(s.id) ?? null, monthPct: pct(s.id) }))}
            />
          ) : <p className="empty">এই শাখায় কোনো শিক্ষার্থী নেই।</p>}
        </div>
      </main>
    </>
  );
}
