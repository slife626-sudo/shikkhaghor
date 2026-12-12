import { and, desc, eq, gte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { attendance, invoices, notices, payments, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { instBase } from '@/lib/paths';

export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ denied?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug);
  const id = inst.id;
  const today = todayBD();
  const monthStart = today.slice(0, 8) + '01';

  const [[st], [att], [coll], [due], recent, latest] = await Promise.all([
    db.select({
      total: sql<number>`count(*)`.mapWith(Number),
      male: sql<number>`count(*) filter (where ${students.gender} = 'male')`.mapWith(Number),
    }).from(students).where(and(eq(students.institutionId, id), eq(students.status, 'active'))),
    db.select({
      marked: sql<number>`count(*)`.mapWith(Number),
      present: sql<number>`count(*) filter (where ${attendance.status} <> 'A')`.mapWith(Number),
    }).from(attendance).where(and(eq(attendance.institutionId, id), eq(attendance.date, today))),
    db.select({ sum: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) })
      .from(payments).where(and(eq(payments.institutionId, id), gte(payments.paidOn, monthStart))),
    db.select({
      sum: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number),
      students: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number),
    }).from(invoices).where(and(eq(invoices.institutionId, id), sql`${invoices.amount} > ${invoices.paid}`)),
    role === 'teacher' ? Promise.resolve([]) : db.query.payments.findMany({
      where: eq(payments.institutionId, id), orderBy: desc(payments.createdAt), limit: 6, with: { student: true },
    }),
    db.query.notices.findMany({ where: eq(notices.institutionId, id), orderBy: desc(notices.publishedOn), limit: 4 }),
  ]);

  const m = +today.slice(5, 7);
  return (
    <>
      <PageHead title="ড্যাশবোর্ড" />
      <main className="page">
        {sp.denied && <p className="alert bad">এই পাতাটি আপনার ভূমিকার জন্য খোলা নয়।</p>}
        <div className="tiles">
          <div className="tile hi"><span>মোট শিক্ষার্থী</span><b>{bn(st.total)}</b><span>ছাত্র {bn(st.male)} · ছাত্রী {bn(st.total - st.male)}</span></div>
          <div className="tile"><span>আজকের উপস্থিতি</span><b>{att.marked ? bn(Math.round((att.present * 100) / att.marked)) + '%' : '—'}</b><span>{att.marked ? `${bn(att.marked)} জনের হাজিরা নেওয়া হয়েছে` : 'আজ এখনো হাজিরা নেওয়া হয়নি'}</span></div>
          {role !== 'teacher' && <>
            <div className="tile"><span>{MONTHS[m - 1]} মাসে আদায়</span><b>{taka(coll.sum)}</b></div>
            <div className="tile"><span>মোট বকেয়া</span><b className="bad">{taka(due.sum)}</b><span>{bn(due.students)} জন শিক্ষার্থী</span></div>
          </>}
        </div>
        <div className="g2">
          {role !== 'teacher' && (
            <div className="card">
              <div className="hd"><h2>সাম্প্রতিক আদায়</h2><Link className="btn s" href={`${instBase(slug)}/admin/fees`}>ফি ও বকেয়া</Link></div>
              <div className="list">
                {recent.length ? recent.map((p) => (
                  <div key={p.id}>
                    <span>{p.student.name}<br /><small className="mute">{p.receiptNo} · {bnDate(p.paidOn)} · {p.method}</small></span>
                    <span><b>{taka(p.amount)}</b> <Link className="sm" href={`${instBase(slug)}/admin/receipts/${p.id}`}>রসিদ</Link></span>
                  </div>
                )) : <p className="mute">এখনো কোনো আদায় নেই।</p>}
              </div>
            </div>
          )}
          <div className="card">
            <div className="hd"><h2>নোটিশ</h2><Link className="btn s" href={`${instBase(slug)}/admin/notices`}>সব নোটিশ</Link></div>
            <div className="list">
              {latest.length ? latest.map((n) => <div key={n.id}><span><b>{n.title}</b><br /><small className="mute">{bnDate(n.publishedOn)}</small></span></div>)
                : <p className="mute">কোনো নোটিশ নেই।</p>}
            </div>
          </div>
        </div>
        {role !== 'accountant' && (
          <div className="row"><Link className="btn p" href={`${instBase(slug)}/admin/attendance`}>হাজিরা নিন</Link>{role === 'admin' && <><Link className="btn" href={`${instBase(slug)}/admin/students/new`}>নতুন ভর্তি</Link><Link className="btn" href={`${instBase(slug)}/admin/notices`}>নোটিশ দিন</Link></>}</div>
        )}
      </main>
    </>
  );
}
