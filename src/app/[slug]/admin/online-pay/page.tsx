import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { payments, students } from '@/db/schema';
import { gatewayPayments, type GatewayStatus } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { GATEWAY_TABLES, missingTables } from '@/lib/db-ready';
import { bnDate, taka } from '@/lib/format';
import { siteOrigin } from '@/lib/origin';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveGateway } from './actions';

export const metadata = { title: 'অনলাইন পেমেন্ট' };

const ST: Record<GatewayStatus, [string, string]> = {
  pending: ['অপেক্ষমাণ', ''], paid: ['পরিশোধিত', 'ok'], failed: ['ব্যর্থ', 'bad'], cancelled: ['বাতিল', ''],
};

export default async function OnlinePay({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; f?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const missing = await missingTables(GATEWAY_TABLES);
  if (missing.length) return <SetupNeeded title="অনলাইন পেমেন্ট" file="neon-update-11.sql" missing={missing} />;
  const g = getConfig(inst.site, inst.type).gateway;
  const hasSecret = Boolean(inst.site?.gatewaySecret);
  const base = `${instBase(slug)}/admin`;
  const filter = sp.f === 'issue' ? 'issue' : sp.f === 'paid' ? 'paid' : '';
  const rows = await db.select({ g: gatewayPayments, name: students.name, code: students.code, receipt: payments.receiptNo })
    .from(gatewayPayments).innerJoin(students, eq(students.id, gatewayPayments.studentId))
    .leftJoin(payments, eq(payments.id, gatewayPayments.paymentId))
    .where(and(eq(gatewayPayments.institutionId, inst.id), filter === 'paid' ? eq(gatewayPayments.status, 'paid') : undefined))
    .orderBy(desc(gatewayPayments.createdAt)).limit(200);
  // রসিদ হয়নি, অথবা বকেয়ার চেয়ে বেশি টাকা এসেছে (নোটে কত বেশি লেখা থাকে)
  const isIssue = (r: (typeof rows)[number]) => r.g.status === 'paid' && (!r.g.paymentId || Boolean(r.g.note));
  const shown = filter === 'issue' ? rows.filter(isIssue) : rows;
  const issues = rows.filter(isIssue).length;
  const origin = await siteOrigin();

  return (
    <>
      <PageHead title="অনলাইন পেমেন্ট" sub={g.enabled ? (g.sandbox ? 'চালু — পরীক্ষামূলক (sandbox)' : 'চালু — আসল লেনদেন') : 'বন্ধ'} />
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {issues > 0 && <p className="alert bad">{issues}টি লেনদেনে টাকা এসেছে কিন্তু রসিদ হয়নি বা বকেয়ার চেয়ে বেশি এসেছে — <Link href="?f=issue">দেখুন</Link>। সাধারণত ফি আগেই হাতে আদায় হয়ে গেলে এমন হয়; ফেরত বা অন্য ফিতে সমন্বয় করুন।</p>}

        {role === 'admin' && (
          <details className="card" open={!g.enabled}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>SSLCommerz সেটিং</summary>
            <p className="sm">অভিভাবক পোর্টাল থেকে বিকাশ, নগদ, রকেট বা কার্ডে ফি দিতে পারবেন; টাকা এলেই রসিদ তৈরি হবে। এর জন্য প্রতিষ্ঠানের নামে <b>SSLCommerz মার্চেন্ট অ্যাকাউন্ট</b> লাগবে (ট্রেড লাইসেন্স/প্রতিষ্ঠানের কাগজ দিয়ে)। আগে sandbox-এ পরীক্ষা করে তারপর আসল চালু করুন।</p>
            <form action={saveGateway.bind(null, slug)}>
              <div className="fg">
                <label>Store ID<input name="storeId" defaultValue={g.storeId} autoComplete="off" /></label>
                <label>Store Password<input name="secret" type="password" autoComplete="new-password" placeholder={hasSecret ? 'সেভ করা আছে — বদলাতে নতুনটা দিন' : ''} /></label>
              </div>
              <div className="row" style={{ gap: 16, margin: '10px 0' }}>
                <label className="sm"><input type="checkbox" name="enabled" defaultChecked={g.enabled} /> চালু</label>
                <label className="sm"><input type="checkbox" name="sandbox" defaultChecked={g.sandbox} /> পরীক্ষামূলক (sandbox) — আসল টাকা কাটে না</label>
              </div>
              <SubmitButton>সেভ করুন</SubmitButton>
            </form>
            <p className="sm mute" style={{ marginTop: 10 }}>SSLCommerz প্যানেলে IPN URL হিসেবে দিন: <code>{origin}/api/pay/{slug}/ipn</code><br />পাসওয়ার্ড শুধু সার্ভারে থাকে, কোনো পাতায় দেখানো হয় না।</p>
          </details>
        )}

        <div className="card">
          <div className="hd"><h2>লেনদেন</h2>
            <span className="row" style={{ gap: 6 }}>
              <Link className={'btn s' + (!filter ? ' p' : '')} href="?">সব</Link>
              <Link className={'btn s' + (filter === 'paid' ? ' p' : '')} href="?f=paid">পরিশোধিত</Link>
              <Link className={'btn s' + (filter === 'issue' ? ' p' : '')} href="?f=issue">সমন্বয় বাকি</Link>
            </span>
          </div>
          <div className="scroll"><table className="tbl">
            <thead><tr><th>তারিখ</th><th>শিক্ষার্থী</th><th>টাকা</th><th>অবস্থা</th><th>রসিদ</th><th>লেনদেন নং</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.g.id}>
                <td>{bnDate(r.g.createdAt.toISOString().slice(0, 10))}</td>
                <td><Link href={`${base}/students/${r.g.studentId}`}>{r.name}</Link><div className="sm mute">{r.code}</div></td>
                <td>{taka(r.g.amount)}</td>
                <td><span className={ST[r.g.status][1]}>{ST[r.g.status][0]}</span>{r.g.note && <div className="sm mute">{r.g.note}</div>}</td>
                <td>{r.receipt && r.g.paymentId ? <Link href={`${base}/receipts/${r.g.paymentId}`}>{r.receipt}</Link> : '—'}</td>
                <td className="sm">{r.g.tranId}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!shown.length && <p className="empty">কোনো লেনদেন নেই।</p>}
        </div>
      </main>
    </>
  );
}
