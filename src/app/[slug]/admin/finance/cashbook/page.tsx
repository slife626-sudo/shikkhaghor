import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { finClosings } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { accountMovements, balanceAsOf, loadAccounts } from '@/lib/finance';
import { addDays, runningBalance } from '@/lib/finance-engine';
import { bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { closeDay } from '../actions';

export const metadata = { title: 'ক্যাশ বুক — হিসাব কেন্দ্র' };
const isDate = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));
const KIND: Record<string, string> = { fee: 'ফি', income: 'আয়', expense: 'ব্যয়', donation: 'দান', transfer: 'স্থানান্তর' };

export default async function CashBook({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ a?: string; from?: string; to?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const fix = canEdit || canVoid;
  const today = todayBD();
  const accs = await loadAccounts(inst.id);
  const base = `${instBase(slug)}/admin/finance`;
  if (!accs.length) {
    return (<><PageHead title="ক্যাশ বুক" /><main className="page"><FinanceNav base={base} active="/cashbook" admin={role === 'admin'} /><p className="alert">আগে <Link href={`${base}/accounts`}>হিসাব খুলুন</Link>।</p></main></>);
  }
  const acc = accs.find((a) => a.id === sp.a) ?? accs[0];
  const to = isDate(sp.to) && sp.to! <= today ? sp.to! : today;
  const from = isDate(sp.from) && sp.from! <= to ? sp.from! : `${to.slice(0, 7)}-01`;
  const [opening, moves, [closing]] = await Promise.all([
    balanceAsOf(inst.id, acc, addDays(from, -1)),
    accountMovements(inst.id, acc, from, to, `${instBase(slug)}/admin`),
    db.select().from(finClosings).where(and(eq(finClosings.accountId, acc.id), eq(finClosings.date, to))),
  ]);
  const rows = runningBalance(opening, moves);
  const inflow = moves.filter((m) => m.amount > 0).reduce((a, m) => a + m.amount, 0);
  const outflow = moves.filter((m) => m.amount < 0).reduce((a, m) => a - m.amount, 0);
  const end = opening + inflow - outflow;

  return (
    <>
      <PageHead title={`ক্যাশ বুক — ${acc.name}`} sub={`${bnDate(from)} থেকে ${bnDate(to)}`}><PrintButton /></PageHead>
      <main className="page">
        <FinanceNav base={base} active="/cashbook" admin={role === 'admin'} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row noprint" action={`${base}/cashbook`}>
          <label className="lb">হিসাব<select name="a" defaultValue={acc.id}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="lb">থেকে<input name="from" type="date" defaultValue={from} max={today} /></label>
          <label className="lb">পর্যন্ত<input name="to" type="date" defaultValue={to} max={today} /></label>
          <button className="btn">দেখুন</button>
          <Link className="btn" href={`${base}/cashbook?a=${acc.id}&from=${today}&to=${today}`}>আজ</Link>
        </form>
        <div className="tiles">
          <div className="tile"><span>শুরুর ব্যালান্স</span><b>{taka(opening)}</b></div>
          <div className="tile"><span>জমা</span><b className="ok">{taka(inflow)}</b></div>
          <div className="tile"><span>খরচ / বের হয়েছে</span><b className="bad">{taka(outflow)}</b></div>
          <div className="tile hi"><span>শেষ ব্যালান্স</span><b>{taka(end)}</b></div>
        </div>

        <div className="card scroll">
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>তারিখ</th><th>ধরন</th><th>বিবরণ</th><th>রসিদ/ভাউচার</th><th className="r">জমা</th><th className="r">খরচ</th><th className="r">ব্যালান্স</th>{fix && <th className="noprint" />}</tr></thead>
              <tbody>
                <tr><td colSpan={6}><i>শুরুর ব্যালান্স</i></td><td className="r">{taka(opening)}</td>{fix && <td className="noprint" />}</tr>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{bnDate(r.date)}</td>
                    <td>{KIND[r.kind] ?? r.kind}</td>
                    <td>{r.text}</td>
                    <td className="sm">{r.href ? <Link href={r.href}>{r.ref}</Link> : r.ref}</td>
                    <td className="r ok">{r.amount > 0 ? taka(r.amount) : ''}</td>
                    <td className="r bad">{r.amount < 0 ? taka(-r.amount) : ''}</td>
                    <td className="r"><b>{taka(r.balance)}</b></td>
                    {fix && <td className="noprint">{r.edit && <Link className="sm" href={r.edit}>সংশোধন</Link>}</td>}
                  </tr>
                ))}
                <tr><td colSpan={4}><b>মোট</b></td><td className="r"><b>{taka(inflow)}</b></td><td className="r"><b>{taka(outflow)}</b></td><td className="r"><b>{taka(end)}</b></td>{fix && <td className="noprint" />}</tr>
              </tbody>
            </table>
          ) : <p className="empty">এই সময়ে কোনো লেনদেন নেই।</p>}
          <p className="sm mute">এই হিসাবে পড়ে: {acc.methods.join(', ') || 'শুধু স্থানান্তর'} মাধ্যমের ফি আদায়, আয়-ব্যয়, দান ও বেতন, আর স্থানান্তর। বাতিল রসিদ ধরা হয় না।</p>
        </div>

        <form className="card noprint" action={closeDay.bind(null, slug, acc.id)}>
          <h2>দৈনিক ক্লোজিং — {bnDate(to)}</h2>
          <p className="sm">দিনের শেষে {acc.name}-এ থাকার কথা: <b>{taka(end)}</b>{closing ? <> · আগে লেখা হয়েছে: গোনা {taka(closing.counted)} ({closing.counted === closing.expected ? 'মিলেছিল' : `পার্থক্য ${taka(closing.counted - closing.expected)}`})</> : null}</p>
          <input type="hidden" name="date" value={to} />
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="lb">আসলে গুনে পাওয়া (৳)<input name="counted" inputMode="numeric" required defaultValue={closing?.counted ?? ''} /></label>
            <label className="lb" style={{ flex: 1, minWidth: 200 }}>মন্তব্য<input name="note" defaultValue={closing?.note ?? ''} placeholder="পার্থক্য থাকলে কারণ" /></label>
            <SubmitButton>ক্লোজিং সেভ করুন</SubmitButton>
          </div>
        </form>
      </main>
    </>
  );
}
