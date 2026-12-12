import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, invoices, payments, students, users } from '@/db/schema';
import { finAdjustments, finInvoiceMeta, finVoids } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { incomeStatement } from '@/lib/finance';
import { pct } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'রিপোর্ট — হিসাব কেন্দ্র' };
const isDate = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));
const S = (c: unknown) => sql<number>`coalesce(sum(${c}),0)`.mapWith(Number);

function Rows({ items, total, label }: { items: { label: string; amount: number }[]; total: number; label: string }) {
  return (
    <>
      {items.map((x) => <tr key={label + x.label}><td style={{ paddingLeft: 24 }}>{x.label}</td><td className="r">{taka(x.amount)}</td><td className="r mute">{bn(pct(x.amount, total))}%</td></tr>)}
      {!items.length && <tr><td style={{ paddingLeft: 24 }} className="mute" colSpan={3}>নেই</td></tr>}
    </>
  );
}

export default async function Reports({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const to = isDate(sp.to) ? sp.to! : today;
  const from = isDate(sp.from) && sp.from! <= to ? sp.from! : `${to.slice(0, 7)}-01`;
  const id = inst.id;
  const inRange = and(eq(payments.institutionId, id), gte(payments.paidOn, from), lte(payments.paidOn, to), sql`${payments.amount} > 0`);

  const [st, byMethod, byUser, byClass, byDay, billing, [conc], [waived], voids] = await Promise.all([
    incomeStatement(id, from, to),
    db.select({ k: payments.method, s: S(payments.amount), n: sql<number>`count(*)`.mapWith(Number) }).from(payments).where(inRange).groupBy(payments.method),
    db.select({ k: users.name, s: S(payments.amount), n: sql<number>`count(*)`.mapWith(Number) }).from(payments).leftJoin(users, eq(users.id, payments.receivedBy)).where(inRange).groupBy(users.name),
    db.select({ k: classes.name, o: classes.sortOrder, s: S(payments.amount), n: sql<number>`count(distinct ${payments.studentId})`.mapWith(Number) })
      .from(payments).innerJoin(students, eq(students.id, payments.studentId)).innerJoin(classes, eq(classes.id, students.classId)).where(inRange).groupBy(classes.name, classes.sortOrder),
    db.select({ d: payments.paidOn, s: S(payments.amount), n: sql<number>`count(*)`.mapWith(Number) }).from(payments).where(inRange).groupBy(payments.paidOn).orderBy(desc(payments.paidOn)),
    db.select({ k: classes.name, o: classes.sortOrder, billed: S(invoices.amount), paid: S(invoices.paid) })
      .from(invoices).innerJoin(students, eq(students.id, invoices.studentId)).innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(invoices.institutionId, id), gte(invoices.dueDate, from), lte(invoices.dueDate, to))).groupBy(classes.name, classes.sortOrder),
    db.select({ s: S(finInvoiceMeta.concession) }).from(finInvoiceMeta).innerJoin(invoices, eq(invoices.id, finInvoiceMeta.invoiceId))
      .where(and(eq(finInvoiceMeta.institutionId, id), gte(invoices.dueDate, from), lte(invoices.dueDate, to))),
    db.select({ s: S(sql`-${finAdjustments.amount}`) }).from(finAdjustments)
      .where(and(eq(finAdjustments.institutionId, id), sql`${finAdjustments.amount} < 0`, gte(sql`(${finAdjustments.createdAt} at time zone 'Asia/Dhaka')::date`, from), lte(sql`(${finAdjustments.createdAt} at time zone 'Asia/Dhaka')::date`, to))),
    db.select({ v: finVoids, no: payments.receiptNo }).from(finVoids).innerJoin(payments, eq(payments.id, finVoids.paymentId))
      .where(and(eq(finVoids.institutionId, id), gte(sql`(${finVoids.createdAt} at time zone 'Asia/Dhaka')::date`, from), lte(sql`(${finVoids.createdAt} at time zone 'Asia/Dhaka')::date`, to))),
  ]);
  const t = st.totals;
  const collected = byMethod.reduce((a, x) => a + x.s, 0);
  const billTot = billing.reduce((a, x) => ({ b: a.b + x.billed, p: a.p + x.paid }), { b: 0, p: 0 });
  const base = `${instBase(slug)}/admin/finance`;
  const q = `from=${from}&to=${to}`;
  const sorted = <T extends { s: number }>(a: T[]) => [...a].sort((x, y) => y.s - x.s);

  return (
    <>
      <PageHead title="আর্থিক রিপোর্ট" sub={`${bnDate(from)} থেকে ${bnDate(to)}`}>
        <a className="btn" href={`${base}/export?type=income&${q}`}>বিবরণী (CSV)</a>
        <a className="btn" href={`${base}/export?type=collections&${q}`}>সব রসিদ (CSV)</a>
        <PrintButton />
      </PageHead>
      <main className="page">
        <FinanceNav base={base} active="/reports" admin={role === 'admin'} />
        <form className="card row noprint" action={`${base}/reports`}>
          <label className="lb">থেকে<input name="from" type="date" defaultValue={from} /></label>
          <label className="lb">পর্যন্ত<input name="to" type="date" defaultValue={to} /></label>
          <button className="btn">দেখুন</button>
          <Link className="btn" href={`${base}/reports?from=${today.slice(0, 4)}-01-01&to=${today}`}>এ বছর</Link>
          <Link className="btn" href={`${base}/reports?from=${today}&to=${today}`}>আজ</Link>
        </form>

        <div className="tiles">
          <div className="tile"><span>মোট আয়</span><b className="ok">{taka(t.income)}</b></div>
          <div className="tile"><span>মোট ব্যয়</span><b className="bad">{taka(t.expense)}</b></div>
          <div className="tile hi"><span>{t.net >= 0 ? 'উদ্বৃত্ত' : 'ঘাটতি'}</span><b className={t.net < 0 ? 'bad' : ''}>{taka(Math.abs(t.net))}</b></div>
          <div className="tile"><span>ছাড় / মওকুফ</span><b>{taka(conc.s + waived.s)}</b><span>ছাড় {taka(conc.s)} · মওকুফ {taka(waived.s)}</span></div>
        </div>

        <div className="card scroll">
          <h2>আয়-ব্যয় বিবরণী</h2>
          <table style={{ fontSize: 14 }}>
            <tbody>
              <tr><td colSpan={3}><b>আয়</b></td></tr>
              <tr><td>ফি আদায়</td><td className="r"><b>{taka(t.fee)}</b></td><td /></tr>
              <Rows items={st.feeBySource} total={t.fee} label="f" />
              <tr><td>অন্যান্য আয়</td><td className="r"><b>{taka(t.other)}</b></td><td /></tr>
              <Rows items={st.otherIncome} total={t.other} label="o" />
              <tr><td>দান</td><td className="r"><b>{taka(t.donations)}</b></td><td /></tr>
              <Rows items={st.donationsByFund} total={t.donations} label="d" />
              <tr><td><b>মোট আয়</b></td><td className="r"><b>{taka(t.income)}</b></td><td /></tr>
              <tr><td colSpan={3}><b>ব্যয়</b></td></tr>
              <Rows items={st.expenses} total={t.expense} label="e" />
              <tr><td><b>মোট ব্যয়</b></td><td className="r"><b>{taka(t.expense)}</b></td><td /></tr>
              <tr><td><b>{t.net >= 0 ? 'উদ্বৃত্ত' : 'ঘাটতি'}</b></td><td className="r"><b className={t.net < 0 ? 'bad' : 'ok'}>{taka(Math.abs(t.net))}</b></td><td /></tr>
            </tbody>
          </table>
          <p className="sm mute">নগদভিত্তিক — যেদিন টাকা এসেছে বা গেছে সেদিনের হিসাবে। বাতিল রসিদ বাদ। একটা রসিদে কয়েকটা খাত থাকলে খাত অনুযায়ী ভাগ করে দেখানো।</p>
        </div>

        <div className="g2">
          <div className="card scroll">
            <h2>মাধ্যম অনুযায়ী আদায়</h2>
            <table style={{ fontSize: 14 }}><tbody>
              {sorted(byMethod).map((x) => <tr key={x.k}><td>{x.k}</td><td className="r">{bn(x.n)}টি</td><td className="r"><b>{taka(x.s)}</b></td><td className="r mute">{bn(pct(x.s, collected))}%</td></tr>)}
            </tbody></table>
          </div>
          <div className="card scroll">
            <h2>কে কত আদায় করেছেন</h2>
            <table style={{ fontSize: 14 }}><tbody>
              {sorted(byUser).map((x) => <tr key={x.k ?? '-'}><td>{x.k ?? '—'}</td><td className="r">{bn(x.n)}টি রসিদ</td><td className="r"><b>{taka(x.s)}</b></td></tr>)}
            </tbody></table>
          </div>
        </div>

        <div className="g2">
          <div className="card scroll">
            <h2>শ্রেণিভিত্তিক — ধার্য বনাম আদায়</h2>
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>শ্রেণি</th><th className="r">ধার্য</th><th className="r">আদায়</th><th>হার</th></tr></thead>
              <tbody>
                {billing.sort((a, b) => a.o - b.o).map((x) => (
                  <tr key={x.k}><td>{x.k}</td><td className="r">{taka(x.billed)}</td><td className="r">{taka(x.paid)}</td>
                    <td style={{ minWidth: 110 }}><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><div className="progress" style={{ height: 10, flex: 1 }}><i style={{ width: `${pct(x.paid, x.billed)}%`, background: pct(x.paid, x.billed) < 60 ? 'var(--bad)' : undefined }} /></div>{bn(pct(x.paid, x.billed))}%</div></td></tr>
                ))}
                <tr><td><b>মোট</b></td><td className="r"><b>{taka(billTot.b)}</b></td><td className="r"><b>{taka(billTot.p)}</b></td><td><b>{bn(pct(billTot.p, billTot.b))}%</b></td></tr>
              </tbody>
            </table>
            <p className="sm mute">যেসব ইনভয়েসের শেষ তারিখ এই সময়ের মধ্যে, তার কতটা এ পর্যন্ত আদায় হয়েছে।</p>
          </div>
          <div className="card scroll">
            <h2>শ্রেণিভিত্তিক আদায় (এই সময়ে)</h2>
            <table style={{ fontSize: 14 }}><tbody>
              {byClass.sort((a, b) => a.o - b.o).map((x) => <tr key={x.k}><td>{x.k}</td><td className="r">{bn(x.n)} জন</td><td className="r"><b>{taka(x.s)}</b></td></tr>)}
            </tbody></table>
          </div>
        </div>

        <div className="g2">
          <div className="card scroll">
            <h2>দিনভিত্তিক আদায়</h2>
            <table style={{ fontSize: 14 }}><tbody>
              {byDay.map((x) => <tr key={x.d}><td>{bnDate(x.d)}</td><td className="r">{bn(x.n)}টি</td><td className="r"><b>{taka(x.s)}</b></td></tr>)}
            </tbody></table>
          </div>
          <div className="card scroll">
            <h2>বাতিল রসিদ ({bn(voids.length)})</h2>
            {voids.length ? (
              <table style={{ fontSize: 14 }}><tbody>
                {voids.map(({ v, no }) => <tr key={v.paymentId}><td>{no}</td><td className="sm">{v.reason}</td><td className="r">{taka(v.originalAmount)}</td></tr>)}
              </tbody></table>
            ) : <p className="mute">নেই।</p>}
          </div>
        </div>
      </main>
    </>
  );
}
