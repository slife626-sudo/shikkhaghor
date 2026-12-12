import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { donations, ledgerEntries, payments } from '@/db/schema';
import { finBudgets } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { linesToText, pct } from '@/lib/finance-engine';
import { bn, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveBudget } from '../actions';

export const metadata = { title: 'বাজেট — হিসাব কেন্দ্র' };
const FEE_LINE = 'ফি আদায়';
const DONATION_LINE = 'দান';

export default async function Budget({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ y?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const thisYear = +today.slice(0, 4);
  const y = Number(sp.y) >= 2000 && Number(sp.y) <= 2100 ? Number(sp.y) : thisYear;
  const [from, to] = [`${y}-01-01`, `${y}-12-31`];
  const [budget, actual, [fee], [don]] = await Promise.all([
    db.select().from(finBudgets).where(and(eq(finBudgets.institutionId, inst.id), eq(finBudgets.year, y))),
    db.select({ type: ledgerEntries.type, category: ledgerEntries.category, s: sql<number>`sum(${ledgerEntries.amount})`.mapWith(Number) }).from(ledgerEntries)
      .where(and(eq(ledgerEntries.institutionId, inst.id), gte(ledgerEntries.entryDate, from), lte(ledgerEntries.entryDate, to))).groupBy(ledgerEntries.type, ledgerEntries.category),
    db.select({ s: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) }).from(payments).where(and(eq(payments.institutionId, inst.id), gte(payments.paidOn, from), lte(payments.paidOn, to))),
    db.select({ s: sql<number>`coalesce(sum(${donations.amount}),0)`.mapWith(Number) }).from(donations).where(and(eq(donations.institutionId, inst.id), gte(donations.receivedOn, from), lte(donations.receivedOn, to))),
  ]);
  // বছরের কতটা গেছে (চলতি বছরে) — তুলনার জন্য
  const elapsed = y < thisYear ? 1 : y > thisYear ? 0 : (+today.slice(5, 7) - 1 + +today.slice(8, 10) / 31) / 12;
  const base = `${instBase(slug)}/admin/finance`;
  const admin = role === 'admin';

  const section = (type: 'income' | 'expense') => {
    const b = new Map(budget.filter((x) => x.type === type).map((x) => [x.category, x.amount]));
    const a = new Map(actual.filter((x) => x.type === type).map((x) => [x.category, x.s]));
    if (type === 'income') { a.set(FEE_LINE, (a.get(FEE_LINE) ?? 0) + fee.s); if (don.s) a.set(DONATION_LINE, (a.get(DONATION_LINE) ?? 0) + don.s); }
    const cats = [...new Set([...b.keys(), ...a.keys()])].sort((x, z) => (b.get(z) ?? 0) - (b.get(x) ?? 0) || (a.get(z) ?? 0) - (a.get(x) ?? 0));
    const tb = [...b.values()].reduce((s, v) => s + v, 0), ta = [...a.values()].reduce((s, v) => s + v, 0);
    return { b, a, cats, tb, ta };
  };
  const inc = section('income'), exp = section('expense');

  const Table = ({ s, type }: { s: ReturnType<typeof section>; type: 'income' | 'expense' }) => (
    <table style={{ fontSize: 14 }}>
      <thead><tr><th>খাত</th><th className="r">বাজেট</th><th className="r">আসল</th><th>ব্যবহার</th><th className="r">{type === 'expense' ? 'বাকি' : 'বাকি লক্ষ্য'}</th></tr></thead>
      <tbody>
        {s.cats.map((c) => {
          const b = s.b.get(c) ?? 0, a = s.a.get(c) ?? 0, p = pct(a, b);
          const over = type === 'expense' && b > 0 && a > b;
          const ahead = type === 'expense' && b > 0 && !over && elapsed > 0 && a / b > elapsed + 0.1;
          return (
            <tr key={c}>
              <td>{c}{!b ? <small className="mute"> (বাজেটে নেই)</small> : null}</td>
              <td className="r">{b ? taka(b) : '—'}</td>
              <td className="r">{taka(a)}</td>
              <td style={{ minWidth: 120 }}>
                {b ? <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <div className="progress" style={{ height: 10, flex: 1 }}><i style={{ width: `${Math.min(100, p)}%`, background: over ? 'var(--bad)' : ahead ? 'var(--warn, #c80)' : undefined }} /></div>
                  <span className={over ? 'bad' : ''}>{bn(p)}%</span>
                </div> : null}
              </td>
              <td className={'r' + (over ? ' bad' : '')}>{b ? taka(b - a) : ''}</td>
            </tr>
          );
        })}
        <tr><td><b>মোট</b></td><td className="r"><b>{taka(s.tb)}</b></td><td className="r"><b>{taka(s.ta)}</b></td><td>{s.tb ? `${bn(pct(s.ta, s.tb))}%` : ''}</td><td className="r"><b>{s.tb ? taka(s.tb - s.ta) : ''}</b></td></tr>
      </tbody>
    </table>
  );

  return (
    <>
      <PageHead title={`বাজেট ${bn(y)}`} sub={y === thisYear ? `বছরের ${bn(Math.round(elapsed * 100))}% সময় পেরিয়েছে` : undefined}><PrintButton /></PageHead>
      <main className="page">
        <FinanceNav base={base} active="/budget" admin={admin} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row noprint" action={`${base}/budget`}>
          <label className="lb">বছর<input name="y" inputMode="numeric" defaultValue={y} /></label>
          <button className="btn">দেখুন</button>
        </form>
        <div className="tiles">
          <div className="tile"><span>বাজেটে আয়</span><b>{taka(inc.tb)}</b><span>আসল {taka(inc.ta)}</span></div>
          <div className="tile"><span>বাজেটে ব্যয়</span><b>{taka(exp.tb)}</b><span>আসল {taka(exp.ta)}</span></div>
          <div className="tile hi"><span>আসল উদ্বৃত্ত</span><b className={inc.ta - exp.ta < 0 ? 'bad' : ''}>{taka(inc.ta - exp.ta)}</b><span>বাজেটে {taka(inc.tb - exp.tb)}</span></div>
        </div>
        <div className="card scroll"><h2>ব্যয়</h2><Table s={exp} type="expense" /><p className="sm mute">লাল = বাজেট পেরিয়েছে · হলুদ = সময়ের তুলনায় খরচ বেশি গতিতে হচ্ছে</p></div>
        <div className="card scroll"><h2>আয়</h2><Table s={inc} type="income" /><p className="sm mute">"{FEE_LINE}" = সব ফি আদায় একসাথে, "{DONATION_LINE}" = লিল্লাহ বোর্ডিংয়ের দান। বাজেটে এই নামেই লিখুন।</p></div>

        {admin && (
          <form className="card noprint" action={saveBudget.bind(null, slug, y)}>
            <h2>{bn(y)} সালের বাজেট লিখুন</h2>
            <p className="sm mute">প্রতি লাইনে: খাতের নাম আর টাকা (যেমন <code>বিদ্যুৎ বিল 60000</code>)। খাতের নাম আয়-ব্যয়/ভাউচারের খাতের সাথে হুবহু মিলতে হবে।</p>
            <div className="g2">
              <label className="lb">ব্যয়ের বাজেট<textarea name="expense" rows={12} defaultValue={linesToText(budget.filter((x) => x.type === 'expense').map((x) => ({ label: x.category, amount: x.amount })))} style={{ width: '100%', fontFamily: 'monospace' }} placeholder={'শিক্ষক-কর্মচারী বেতন 1800000\nবিদ্যুৎ বিল 60000'} /></label>
              <label className="lb">আয়ের বাজেট<textarea name="income" rows={12} defaultValue={linesToText(budget.filter((x) => x.type === 'income').map((x) => ({ label: x.category, amount: x.amount })))} style={{ width: '100%', fontFamily: 'monospace' }} placeholder={`${FEE_LINE} 2400000\nঅনুদান 100000`} /></label>
            </div>
            <div className="actions"><SubmitButton>বাজেট সেভ করুন</SubmitButton></div>
          </form>
        )}
      </main>
    </>
  );
}
