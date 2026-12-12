import { and, eq, gte, lt, lte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { invoices, ledgerEntries, paymentReports, payments } from '@/db/schema';
import { finBudgets, finInvoiceMeta } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { balanceAsOf, loadAccounts } from '@/lib/finance';
import { daysInMonth, pct } from '@/lib/finance-engine';
import { bn, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'হিসাব কেন্দ্র' };

const S = (c: unknown) => sql<number>`coalesce(sum(${c}),0)`.mapWith(Number);

export default async function FinanceHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  const mFrom = `${today.slice(0, 7)}-01`;
  const mTo = `${today.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const yFrom = `${y}-01-01`, yTo = `${y}-12-31`;
  const id = inst.id;

  const [[billed], [coll], [todayColl], [due], [overdue], [exp], [conc], [{ n: pending }], byMonth, accs, [budget]] = await Promise.all([
    db.select({ s: S(invoices.amount) }).from(invoices).where(and(eq(invoices.institutionId, id), gte(invoices.dueDate, mFrom), lte(invoices.dueDate, mTo))),
    db.select({ s: S(payments.amount), n: sql<number>`count(*) filter (where ${payments.amount} > 0)`.mapWith(Number) }).from(payments).where(and(eq(payments.institutionId, id), gte(payments.paidOn, mFrom), lte(payments.paidOn, today))),
    db.select({ s: S(payments.amount) }).from(payments).where(and(eq(payments.institutionId, id), eq(payments.paidOn, today))),
    db.select({ s: S(sql`${invoices.amount} - ${invoices.paid}`), n: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number) }).from(invoices).where(and(eq(invoices.institutionId, id), sql`${invoices.amount} > ${invoices.paid}`)),
    db.select({ s: S(sql`${invoices.amount} - ${invoices.paid}`) }).from(invoices).where(and(eq(invoices.institutionId, id), sql`${invoices.amount} > ${invoices.paid}`, lt(invoices.dueDate, today))),
    db.select({ s: S(ledgerEntries.amount) }).from(ledgerEntries).where(and(eq(ledgerEntries.institutionId, id), eq(ledgerEntries.type, 'expense'), gte(ledgerEntries.entryDate, mFrom), lte(ledgerEntries.entryDate, today))),
    db.select({ s: S(finInvoiceMeta.concession) }).from(finInvoiceMeta).innerJoin(invoices, eq(invoices.id, finInvoiceMeta.invoiceId))
      .where(and(eq(finInvoiceMeta.institutionId, id), gte(invoices.dueDate, yFrom), lte(invoices.dueDate, yTo))),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(paymentReports).where(and(eq(paymentReports.institutionId, id), eq(paymentReports.status, 'pending'))),
    Promise.all([
      db.select({ m: sql<number>`extract(month from ${invoices.dueDate})`.mapWith(Number), s: S(invoices.amount) }).from(invoices)
        .where(and(eq(invoices.institutionId, id), gte(invoices.dueDate, yFrom), lte(invoices.dueDate, yTo))).groupBy(sql`1`),
      db.select({ m: sql<number>`extract(month from ${payments.paidOn})`.mapWith(Number), s: S(payments.amount) }).from(payments)
        .where(and(eq(payments.institutionId, id), gte(payments.paidOn, yFrom), lte(payments.paidOn, yTo))).groupBy(sql`1`),
      db.select({ m: sql<number>`extract(month from ${ledgerEntries.entryDate})`.mapWith(Number), s: S(ledgerEntries.amount) }).from(ledgerEntries)
        .where(and(eq(ledgerEntries.institutionId, id), eq(ledgerEntries.type, 'expense'), gte(ledgerEntries.entryDate, yFrom), lte(ledgerEntries.entryDate, yTo))).groupBy(sql`1`),
    ]),
    loadAccounts(id),
    db.select({ s: S(finBudgets.amount) }).from(finBudgets).where(and(eq(finBudgets.institutionId, id), eq(finBudgets.year, y), eq(finBudgets.type, 'expense'))),
  ]);
  const balances = await Promise.all(accs.filter((a) => a.active).map(async (a) => ({ a, bal: await balanceAsOf(id, a, today) })));
  const [bm, cm, em] = byMonth.map((rows) => new Map(rows.map((r) => [r.m, r.s])));
  const max = Math.max(1, ...[bm, cm, em].flatMap((x) => [...x.values()]));
  const yearExp = [...em.values()].reduce((a, b) => a + b, 0);
  const base = `${instBase(slug)}/admin/finance`;

  return (
    <>
      <PageHead title="হিসাব কেন্দ্র" sub={`${MONTHS[m - 1]} ${bn(y)}`}>
        <Link className="btn" href={`${base}/vouchers`}>নতুন ভাউচার</Link>
        <Link className="btn p" href={`${base}/generate`}>ইনভয়েস তৈরি</Link>
      </PageHead>
      <main className="page">
        <FinanceNav base={base} active="" admin={role === 'admin'} />
        <div className="tiles">
          <div className="tile hi"><span>এ মাসে আদায়</span><b>{taka(coll.s)}</b><span>ধার্য {taka(billed.s)} · আদায়ের হার {bn(pct(coll.s, billed.s))}%</span></div>
          <div className="tile"><span>আজকের আদায়</span><b>{taka(todayColl.s)}</b></div>
          <div className="tile"><span>মোট বকেয়া</span><b className="bad">{taka(due.s)}</b><span>{bn(due.n)} জন · মেয়াদোত্তীর্ণ {taka(overdue.s)}</span></div>
          <div className="tile"><span>এ মাসে ব্যয়</span><b>{taka(exp.s)}</b><span>{budget.s ? `বছরের বাজেটের ${bn(pct(yearExp, budget.s))}% খরচ হয়েছে` : 'বাজেট দেওয়া নেই'}</span></div>
          <div className="tile"><span>{bn(y)}-এ মোট ছাড়/বৃত্তি</span><b>{taka(conc.s)}</b></div>
          {pending > 0 && <div className="tile"><span>যাচাইয়ের অপেক্ষায়</span><b className="warn">{bn(pending)}টি</b><span><Link href={`${instBase(slug)}/admin/verify`}>পেমেন্ট যাচাই →</Link></span></div>}
        </div>

        <div className="g2">
          <div className="card">
            <div className="hd"><h2>হিসাবের ব্যালান্স (আজ)</h2><Link className="sm" href={`${base}/accounts`}>সব →</Link></div>
            {balances.length ? (
              <div className="list">
                {balances.map(({ a, bal }) => (
                  <div key={a.id}>
                    <span>{a.name}<br /><small className="mute">{a.methods.join(', ') || 'শুধু স্থানান্তর'}</small></span>
                    <span><b className={bal < 0 ? 'bad' : ''}>{taka(bal)}</b> <Link className="sm" href={`${base}/cashbook?a=${a.id}`}>ক্যাশ বুক</Link></span>
                  </div>
                ))}
                <div><b>মোট</b><b>{taka(balances.reduce((s, x) => s + x.bal, 0))}</b></div>
              </div>
            ) : <p className="mute">এখনো কোনো হিসাব খোলা হয়নি। {role === 'admin' && <Link href={`${base}/accounts`}>হিসাব খুলুন →</Link>}</p>}
          </div>
          <div className="card scroll">
            <h2>{bn(y)} — মাসভিত্তিক</h2>
            <table style={{ fontSize: 13 }}>
              <thead><tr><th>মাস</th><th>ধার্য / আদায় / ব্যয়</th><th className="r">আদায়</th><th className="r">ব্যয়</th></tr></thead>
              <tbody>
                {MONTHS.map((name, i) => {
                  const b = bm.get(i + 1) ?? 0, c = cm.get(i + 1) ?? 0, e = em.get(i + 1) ?? 0;
                  if (i + 1 > m && !b) return null;
                  return (
                    <tr key={name}>
                      <td>{name}</td>
                      <td style={{ minWidth: 140 }}>
                        <div className="progress" style={{ height: 5, background: 'transparent' }}><i style={{ width: `${(b / max) * 100}%`, opacity: 0.35 }} /></div>
                        <div className="progress" style={{ height: 5, background: 'transparent' }}><i style={{ width: `${(c / max) * 100}%` }} /></div>
                        <div className="progress" style={{ height: 5, background: 'transparent' }}><i style={{ width: `${(e / max) * 100}%`, background: 'var(--bad)' }} /></div>
                      </td>
                      <td className="r">{taka(c)}<br /><small className="mute">{b ? `${bn(pct(c, b))}%` : ''}</small></td>
                      <td className="r">{taka(e)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="sm mute">হালকা = ধার্য (ওই মাসে শেষ তারিখ), গাঢ় = আদায়, লাল = ব্যয়।</p>
          </div>
        </div>
      </main>
    </>
  );
}
