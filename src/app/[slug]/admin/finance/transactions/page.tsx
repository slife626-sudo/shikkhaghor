import Link from 'next/link';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { PAYMENT_METHODS } from '@/lib/terms';
import { allTransactions } from '@/lib/transactions';
import { parseFilter, TX_KIND, txTotals } from '@/lib/transactions-engine';

export const metadata = { title: 'সব লেনদেন — হিসাব কেন্দ্র' };
const SHOW = 1000;

export default async function Transactions({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const today = todayBD();
  const f = parseFilter(sp, today);
  const base = `${instBase(slug)}/admin`;
  const rows = await allTransactions(inst.id, f, base);
  const t = txTotals(rows);
  const qs = new URLSearchParams({ from: f.from, to: f.to, ...(f.kind ? { k: f.kind } : {}), ...(f.method ? { m: f.method } : {}), ...(f.q ? { q: f.q } : {}) }).toString();
  const fix = canEdit || canVoid;

  return (
    <>
      <PageHead title="সব লেনদেন" sub={`${bnDate(f.from)} থেকে ${bnDate(f.to)} — ফি, আয়-ব্যয়, বিল, দান ও স্থানান্তর এক তালিকায়`}>
        <PrintButton /><a className="btn" href={`${base}/finance/transactions/export?${qs}`}>CSV (Excel)</a>
      </PageHead>
      <main className="page">
        <FinanceNav base={`${base}/finance`} active="/transactions" admin={role === 'admin'} />
        <form className="card row noprint" action={`${base}/finance/transactions`}>
          <label className="lb">থেকে<input name="from" type="date" defaultValue={f.from} max={today} /></label>
          <label className="lb">পর্যন্ত<input name="to" type="date" defaultValue={f.to} max={today} /></label>
          <label className="lb">ধরন<select name="k" defaultValue={f.kind}>
            <option value="">সব</option><option value="in">শুধু জমা</option><option value="out">শুধু খরচ</option>
            {Object.entries(TX_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label className="lb">মাধ্যম<select name="m" defaultValue={f.method}><option value="">সব</option>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="lb" style={{ flex: '2 1 200px' }}>খুঁজুন<input name="q" defaultValue={f.q} placeholder="নাম, রসিদ নং, খাত, নোট…" /></label>
          <button className="btn p">দেখুন</button>
          <Link className="btn" href={`${base}/finance/transactions?from=${today}&to=${today}`}>আজ</Link>
        </form>

        <div className="tiles">
          <div className="tile"><span>মোট জমা</span><b className="ok">{taka(t.inAmt)}</b></div>
          <div className="tile"><span>মোট খরচ</span><b className="bad">{taka(t.outAmt)}</b></div>
          <div className="tile hi"><span>নিট (জমা − খরচ)</span><b>{taka(t.net)}</b></div>
          <div className="tile"><span>লেনদেন</span><b>{bn(t.count)}টি</b></div>
        </div>
        <div className="card row sm" style={{ gap: 14 }}>
          {(Object.keys(TX_KIND) as (keyof typeof TX_KIND)[]).filter((k) => t.byKind[k]).map((k) => <span key={k} style={{ flex: 'none' }}>{TX_KIND[k]}: <b>{taka(t.byKind[k])}</b></span>)}
        </div>

        <div className="card scroll">
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>তারিখ</th><th>ধরন</th><th>নাম / বিবরণ</th><th>রসিদ / ভাউচার</th><th>খাত</th><th>মাধ্যম</th><th className="r">জমা</th><th className="r">খরচ</th><th>লিখেছেন</th>{fix && <th className="noprint" />}</tr></thead>
              <tbody>
                {rows.slice(0, SHOW).map((r, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{bnDate(r.date)}</td>
                    <td><span className="chip">{TX_KIND[r.kind]}</span></td>
                    <td>{r.party}{r.note ? <><br /><small className="mute">{r.note}</small></> : null}</td>
                    <td className="sm">{r.href && r.ref ? <Link href={r.href}>{r.ref}</Link> : r.ref}</td>
                    <td className="sm">{r.category}</td>
                    <td className="sm">{r.method}</td>
                    <td className="r ok">{r.inAmt ? taka(r.inAmt) : ''}</td>
                    <td className="r bad">{r.outAmt ? taka(r.outAmt) : r.moved ? <span className="mute">↔ {taka(r.moved)}</span> : ''}</td>
                    <td className="sm">{r.by}</td>
                    {fix && <td className="noprint">{r.edit && <Link className="sm" href={r.edit}>সংশোধন</Link>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">এই সময়ে কোনো লেনদেন নেই।</p>}
          {rows.length > SHOW && <p className="sm warn">প্রথম {bn(SHOW)}টি দেখানো হলো — বাকিগুলো CSV-তে আছে, অথবা তারিখ ছোট করুন।</p>}
          <p className="sm mute">স্থানান্তর (↔) জমা-খরচে ধরা হয় না — টাকা প্রতিষ্ঠানের এক হিসাব থেকে আরেক হিসাবে যায়। বাতিল করা লেনদেন এখানে নেই, "বাতিল তালিকা"-য় আছে।</p>
        </div>
      </main>
    </>
  );
}
