import { and, desc, eq, gte } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { attendance, invoices, payments, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PayForm } from '@/components/PayForm';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { takePayment } from '../actions';
import { instBase } from '@/lib/paths';

export default async function StudentProfile({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ e?: string; new?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug);
  const s = await db.query.students.findFirst({
    where: and(eq(students.id, id), eq(students.institutionId, inst.id)),
    with: { class: true, section: true, guardian: true, photo: true },
  });
  if (!s) notFound();
  const today = todayBD();
  const from = new Date(Date.parse(today) - 34 * 86400000).toISOString().slice(0, 10);
  const [inv, pays, att] = await Promise.all([
    db.query.invoices.findMany({ where: eq(invoices.studentId, s.id), orderBy: desc(invoices.dueDate) }),
    db.query.payments.findMany({ where: eq(payments.studentId, s.id), orderBy: desc(payments.createdAt), limit: 20 }),
    db.select({ date: attendance.date, status: attendance.status }).from(attendance).where(and(eq(attendance.studentId, s.id), gte(attendance.date, from))),
  ]);
  // গত ৫ সপ্তাহের ক্যালেন্ডার (রবিবার থেকে শুরু)
  const attMap = new Map(att.map((a) => [a.date, a.status]));
  const start = new Date(Date.parse(from));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const calDays: string[] = [];
  for (let d = new Date(start); d.toISOString().slice(0, 10) <= today; d.setUTCDate(d.getUTCDate() + 1)) calDays.push(d.toISOString().slice(0, 10));
  const attPresent = att.filter((a) => a.status !== 'A').length;
  const due = inv.filter((i) => i.amount > i.paid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueTotal = due.reduce((a, i) => a + i.amount - i.paid, 0);
  const canCollect = role !== 'teacher';

  return (
    <>
      <PageHead title={s.name} sub={`${s.class.name} · ${s.section.name} · রোল ${bn(s.roll)} · আইডি ${bn(s.code)}`} />
      <main className="page">
        {sp.new && <p className="alert ok">ভর্তি সম্পন্ন হয়েছে। ভর্তি ফি ও চলতি মাসের বেতনের ইনভয়েস তৈরি হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="g2">
          <div className="card">
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
              <div className="av" style={{ width: 72, height: 72 }}>
                {s.photo?.url ? <img src={s.photo.url} alt="" /> : s.name[0]}
              </div>
              <div><h2 style={{ margin: 0 }}>{s.name}</h2><span className="mute">{term(inst.type).program}: {s.class.name} · {s.section.name}</span></div>
            </div>
            <div className="fg">
              {[
                ['পিতা / অভিভাবক', s.guardian.name], ['মোবাইল', bn(s.guardian.phone)], ['জন্ম তারিখ', bnDate(s.dob)],
                ['রক্তের গ্রুপ', s.bloodGroup ?? '—'], ['ধর্ম', s.religion ?? '—'], ['ঠিকানা', s.address ?? '—'],
                ['ভর্তির তারিখ', bnDate(s.admittedOn)], ['বেতনে ছাড়', s.discountPct ? `${bn(s.discountPct)}%` : 'নেই'],
              ].map(([k, v]) => <div key={k}><div className="sm mute">{k}</div><b>{v}</b></div>)}
            </div>
          </div>

          <div className="card">
            <div className="hd"><h2>বকেয়া</h2><b className={dueTotal ? 'bad' : 'ok'} style={{ fontSize: 22 }}>{dueTotal ? taka(dueTotal) : 'নেই'}</b></div>
            {due.length > 0 && canCollect
              ? <PayForm action={takePayment.bind(null, slug)} studentId={s.id} invoices={due.map((i) => ({ id: i.id, label: i.label, due: i.amount - i.paid }))} />
              : due.length > 0 && <div className="list">{due.map((i) => <div key={i.id}><span>{i.label}</span><b>{taka(i.amount - i.paid)}</b></div>)}</div>}
          </div>
        </div>

        <div className="card">
          <div className="hd">
            <h2>হাজিরা — গত ৫ সপ্তাহ</h2>
            <span>{att.length ? <>উপস্থিতি <b className={attPresent * 100 / att.length < 75 ? 'bad' : 'ok'}>{bn(Math.round(attPresent * 100 / att.length))}%</b> · অনুপস্থিত {bn(att.length - attPresent)} দিন</> : <span className="mute">এখনো হাজিরা নেই</span>}</span>
          </div>
          <div className="cal" style={{ maxWidth: 520 }}>
            {['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'].map((w) => <b key={w} className="sm mute">{w}</b>)}
            {calDays.map((d) => {
              const st = attMap.get(d);
              return <span key={d} className={st ?? (d < from ? 'x' : '')} title={bnDate(d)}>{bn(+d.slice(8))}</span>;
            })}
          </div>
          <p className="sm mute">সবুজ উপস্থিত, লাল অনুপস্থিত, কমলা দেরিতে, ধূসর হাজিরা নেওয়া হয়নি।</p>
        </div>

        <div className="g2">
          <div className="card scroll">
            <h2>ফি লেজার</h2>
            <table className="stack">
              <thead><tr><th>তারিখ</th><th>বিবরণ</th><th className="r">ধার্য</th><th className="r">পরিশোধ</th></tr></thead>
              <tbody>{inv.map((i) => (
                <tr key={i.id}>
                  <td data-l="তারিখ">{bnDate(i.dueDate)}</td><td data-l="বিবরণ">{i.label}</td>
                  <td data-l="ধার্য" className="r">{taka(i.amount)}</td>
                  <td data-l="পরিশোধ" className={'r ' + (i.paid >= i.amount ? 'ok' : i.paid ? 'warn' : 'bad')}>{taka(i.paid)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="card">
            <h2>রসিদ</h2>
            <div className="list">
              {pays.length ? pays.map((p) => (
                <div key={p.id}>
                  <span>{p.receiptNo}<br /><small className="mute">{bnDate(p.paidOn)} · {p.method}</small></span>
                  <span><b>{taka(p.amount)}</b> <Link className="sm" href={`${instBase(slug)}/admin/receipts/${p.id}`}>দেখুন</Link></span>
                </div>
              )) : <p className="mute">এখনো কোনো রসিদ নেই।</p>}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
