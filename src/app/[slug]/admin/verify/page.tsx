import { and, desc, eq, ne } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { paymentReports } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { acceptReport, rejectReport } from './actions';

export const metadata = { title: 'পেমেন্ট যাচাই' };

export default async function VerifyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; r?: string; x?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const [pending, done] = await Promise.all([
    db.query.paymentReports.findMany({ where: and(eq(paymentReports.institutionId, inst.id), eq(paymentReports.status, 'pending')), orderBy: desc(paymentReports.createdAt), with: { student: { with: { class: true } } } }),
    db.query.paymentReports.findMany({ where: and(eq(paymentReports.institutionId, inst.id), ne(paymentReports.status, 'pending')), orderBy: desc(paymentReports.createdAt), limit: 30, with: { student: true } }),
  ]);
  const base = `${instBase(slug)}/admin`;

  return (
    <>
      <PageHead title="পেমেন্ট যাচাই" sub={`${bn(pending.length)}টি অপেক্ষায়`} />
      <main className="page">
        {sp.ok === 'accepted' && <p className="alert ok">গ্রহণ করা হয়েছে, রসিদ তৈরি হয়েছে। {sp.r && <Link href={`${base}/receipts/${sp.r}`}>রসিদ দেখুন</Link>}</p>}
        {sp.ok === 'accepted' && Number(sp.x) > 0 && <p className="alert bad">জমার টাকা মোট বকেয়ার চেয়ে {taka(Number(sp.x))} বেশি। রসিদে শুধু বকেয়াটুকু উঠেছে — বাড়তি টাকা ফেরত দিন বা পরের ফিতে সমন্বয় করুন (রসিদের নোটেও লেখা আছে)।</p>}
        {sp.ok === 'rejected' && <p className="alert ok">বাতিল করা হয়েছে — অভিভাবক পোর্টালে দেখতে পাবেন।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card">
          <h2>অভিভাবকের পাঠানো পেমেন্ট</h2>
          <p className="mute sm">বিকাশ/নগদের স্টেটমেন্টে TrxID আর টাকা মিলিয়ে তারপর গ্রহণ করুন। গ্রহণ করলে পুরোনো বকেয়া থেকে শুরু করে টাকা বসে আর রসিদ তৈরি হয়।</p>
          <div className="scroll"><table className="stack">
            <thead><tr><th>শিক্ষার্থী</th><th>তারিখ</th><th>মাধ্যম</th><th>TrxID</th><th>প্রেরক</th><th className="r">টাকা</th><th /></tr></thead>
            <tbody>
              {pending.map((r) => (
                <tr key={r.id}>
                  <td data-l="শিক্ষার্থী"><Link href={`${base}/students/${r.studentId}`}><b>{r.student.name}</b></Link><br /><small className="mute">{r.student.class.name} · রোল {bn(r.student.roll)}</small></td>
                  <td data-l="তারিখ">{bnDate(r.createdAt)}</td>
                  <td data-l="মাধ্যম">{r.method}</td>
                  <td data-l="TrxID"><b>{r.trxId}</b></td>
                  <td data-l="প্রেরক">{bn(r.payerPhone)}</td>
                  <td data-l="টাকা" className="r"><b>{taka(r.amount)}</b></td>
                  <td className="r">
                    <form action={rejectReport.bind(null, slug, r.id)} style={{ display: 'inline' }}><button className="btn s d">বাতিল</button></form>{' '}
                    <form action={acceptReport.bind(null, slug, r.id)} style={{ display: 'inline' }}><button className="btn s p">গ্রহণ</button></form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {!pending.length && <p className="empty">যাচাইয়ের অপেক্ষায় কিছু নেই।</p>}
        </div>
        {done.length > 0 && (
          <div className="card">
            <h2>আগে যাচাই করা</h2>
            <div className="list">
              {done.map((r) => (
                <div key={r.id}>
                  <span>{r.student.name} · {r.method} · {r.trxId}<br /><small className="mute">{bnDate(r.createdAt)}</small></span>
                  <span><b>{taka(r.amount)}</b> <span className="chip">{r.status === 'accepted' ? 'গৃহীত' : 'বাতিল'}</span>
                    {r.paymentId && <Link className="sm" href={`${base}/receipts/${r.paymentId}`}> রসিদ</Link>}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
