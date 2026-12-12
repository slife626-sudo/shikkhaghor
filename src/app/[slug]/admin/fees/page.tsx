import { and, desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, guardians, invoices, payments, sections, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { generateMonth } from './actions';
import { instBase } from '@/lib/paths';

export default async function FeesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ made?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)];

  const dueSum = sql<number>`sum(${invoices.amount} - ${invoices.paid})`.mapWith(Number);
  const months = sql<number>`count(distinct ${invoices.ref})`.mapWith(Number);
  const [defaulters, todays] = await Promise.all([
    db.select({
      id: students.id, name: students.name, roll: students.roll, cls: classes.name, sec: sections.name, phone: guardians.phone,
      due: dueSum, months,
    })
      .from(invoices)
      .innerJoin(students, eq(students.id, invoices.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .innerJoin(sections, eq(sections.id, students.sectionId))
      .innerJoin(guardians, eq(guardians.id, students.guardianId))
      .where(and(eq(invoices.institutionId, inst.id), sql`${invoices.amount} > ${invoices.paid}`, eq(students.status, 'active')))
      .groupBy(students.id, classes.name, sections.name, guardians.phone)
      .orderBy(desc(dueSum))
      .limit(300),
    db.query.payments.findMany({
      where: and(eq(payments.institutionId, inst.id), eq(payments.paidOn, today)),
      orderBy: desc(payments.createdAt), with: { student: true },
    }),
  ]);
  const totalDue = defaulters.reduce((a, d) => a + d.due, 0);
  const nextM = m === 12 ? 1 : m + 1, nextY = m === 12 ? y + 1 : y;

  return (
    <>
      <PageHead title="ফি ও বকেয়া" />
      <main className="page">
        {sp.made && <p className="alert ok">{bn(sp.made)}টি নতুন ইনভয়েস তৈরি হয়েছে (আগে থেকে থাকাগুলো বাদ)।</p>}
        <div className="tiles">
          <div className="tile hi"><span>মোট বকেয়া</span><b>{taka(totalDue)}</b><span>{bn(defaulters.length)} জন শিক্ষার্থী</span></div>
          <div className="tile"><span>আজকের আদায়</span><b>{taka(todays.reduce((a, p) => a + p.amount, 0))}</b><span>{bn(todays.length)}টি রসিদ</span></div>
        </div>
        <div className="card">
          <h2>মাসিক বেতনের ইনভয়েস</h2>
          <p className="mute">সব সক্রিয় শিক্ষার্থীর জন্য একসাথে তৈরি হয়, ছাড় নিজে থেকে বাদ যায়। দুবার চাপলেও ডুপ্লিকেট হয় না।</p>
          <div className="row">
            <form action={generateMonth.bind(null, slug, y, m)}><button className="btn">{MONTHS[m - 1]} {bn(y)}</button></form>
            <form action={generateMonth.bind(null, slug, nextY, nextM)}><button className="btn p">{MONTHS[nextM - 1]} {bn(nextY)}</button></form>
          </div>
        </div>
        <div className="card scroll">
          <h2>বকেয়া তালিকা</h2>
          {defaulters.length ? (
            <table className="stack">
              <thead><tr><th>নাম</th><th>শ্রেণি</th><th>বকেয়া খাত</th><th className="r">টাকা</th><th>ফোন</th><th /></tr></thead>
              <tbody>{defaulters.map((d) => (
                <tr key={d.id}>
                  <td data-l="নাম"><b>{d.name}</b></td>
                  <td data-l="শ্রেণি">{d.cls} · {d.sec} · রোল {bn(d.roll)}</td>
                  <td data-l="বকেয়া খাত"><span className={'chip ' + (d.months >= 3 ? 'bad' : '')}>{bn(d.months)}টি</span></td>
                  <td data-l="টাকা" className="r"><b>{taka(d.due)}</b></td>
                  <td data-l="ফোন">{bn(d.phone)}</td>
                  <td className="r"><Link className="btn p s" href={`${instBase(slug)}/admin/students/${d.id}`}>আদায়</Link></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="empty">কোনো বকেয়া নেই।</p>}
        </div>
        <div className="card">
          <h2>আজকের রসিদ</h2>
          <div className="list">
            {todays.length ? todays.map((p) => (
              <div key={p.id}><span>{p.student.name}<br /><small className="mute">{p.receiptNo} · {p.method} · {bnDate(p.paidOn)}</small></span>
                <span><b>{taka(p.amount)}</b> <Link className="sm" href={`${instBase(slug)}/admin/receipts/${p.id}`}>রসিদ</Link></span></div>
            )) : <p className="mute">আজ এখনো কোনো আদায় হয়নি।</p>}
          </div>
        </div>
      </main>
    </>
  );
}
