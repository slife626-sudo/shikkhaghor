import { desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { finClosings, finTransfers, type finAccounts } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { ACCOUNT_KIND_LABEL, balanceAsOf, loadAccounts } from '@/lib/finance';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { PAYMENT_METHODS } from '@/lib/terms';
import { saveAccount, setupAccounts, transfer } from '../actions';

export const metadata = { title: 'হিসাব ও স্থানান্তর — হিসাব কেন্দ্র' };

function AccountFields({ a, taken }: { a?: typeof finAccounts.$inferSelect; taken: Set<string> }) {
  return (
    <>
      <div className="fg">
        <label>নাম<input name="name" required defaultValue={a?.name} placeholder="যেমন ইসলামী ব্যাংক, চলতি হিসাব" /></label>
        <label>ধরন<select name="kind" defaultValue={a?.kind ?? 'bank'}>{Object.entries(ACCOUNT_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>হিসাব নম্বর<input name="accountNo" defaultValue={a?.accountNo ?? ''} /></label>
        <label>শুরুর ব্যালান্স (৳)<input name="openingBalance" inputMode="numeric" defaultValue={a?.openingBalance ?? 0} /></label>
        <label>শুরুর তারিখ<input name="openingDate" type="date" required defaultValue={a?.openingDate ?? todayBD()} /></label>
        {a && <label style={{ alignSelf: 'end' }}><span><input type="checkbox" name="active" defaultChecked={a.active} /> চালু</span></label>}
      </div>
      <p className="sm" style={{ margin: '10px 0 4px' }}>কোন মাধ্যমের টাকা এই হিসাবে পড়ে:</p>
      <div className="row">
        {PAYMENT_METHODS.map((m) => {
          const mine = a?.methods.includes(m) ?? false;
          return (
            <label key={m} className="sm"><input type="checkbox" name="methods" value={m} defaultChecked={mine} disabled={!mine && taken.has(m)} /> {m}{!mine && taken.has(m) ? ' (অন্য হিসাবে)' : ''}</label>
          );
        })}
      </div>
    </>
  );
}

export default async function Accounts({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const accs = await loadAccounts(inst.id);
  const [bals, trs, closings] = await Promise.all([
    Promise.all(accs.map((a) => balanceAsOf(inst.id, a, today))),
    db.select().from(finTransfers).where(eq(finTransfers.institutionId, inst.id)).orderBy(desc(finTransfers.date), desc(finTransfers.createdAt)).limit(20),
    db.select().from(finClosings).where(eq(finClosings.institutionId, inst.id)).orderBy(desc(finClosings.date)).limit(15),
  ]);
  const name = new Map(accs.map((a) => [a.id, a.name]));
  const admin = role === 'admin';
  const base = `${instBase(slug)}/admin/finance`;
  const allTaken = (except?: string) => new Set(accs.filter((a) => a.id !== except).flatMap((a) => a.methods));
  const unmapped = PAYMENT_METHODS.filter((m) => !accs.some((a) => a.methods.includes(m)));

  return (
    <>
      <PageHead title="হিসাব ও স্থানান্তর" sub="ক্যাশ, ব্যাংক ও মোবাইল ব্যাংকিংয়ের আলাদা ব্যালান্স" />
      <main className="page">
        <FinanceNav base={base} active="/accounts" admin={admin} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {!accs.length && (
          <div className="card">
            <p>প্রতিটি আদায়, ব্যয়, দান আর বেতনে একটা "মাধ্যম" (ক্যাশ, বিকাশ, ব্যাংক…) লেখা থাকে। মাধ্যম অনুযায়ী টাকাগুলো আলাদা হিসাবে ধরা হয়, তাই কোন হিসাবে এখন কত আছে আর দিনশেষে ক্যাশ মিলছে কিনা দেখা যায়।</p>
            {admin ? <form action={setupAccounts.bind(null, slug)}><SubmitButton>ক্যাশ, ব্যাংক ও মোবাইল — তিনটা হিসাব খুলুন</SubmitButton></form> : <p className="mute">অ্যাডমিন হিসাব খুলবেন।</p>}
          </div>
        )}
        {unmapped.length > 0 && accs.length > 0 && <p className="alert">"{unmapped.join(', ')}" মাধ্যম কোনো হিসাবে নেই — এই মাধ্যমের লেনদেন কোনো ব্যালান্সে ধরা হচ্ছে না।</p>}

        <div className="g2">
          {accs.map((a, i) => (
            <div key={a.id} className="card" style={a.active ? undefined : { opacity: 0.6 }}>
              <div className="hd"><h2>{a.name}</h2><span className="chip">{ACCOUNT_KIND_LABEL[a.kind]}</span></div>
              <p style={{ fontSize: 28, margin: '4px 0' }}><b className={bals[i] < 0 ? 'bad' : ''}>{taka(bals[i])}</b></p>
              <p className="sm mute">মাধ্যম: {a.methods.join(', ') || '—'}{a.accountNo ? ` · ${a.accountNo}` : ''} · শুরু {bnDate(a.openingDate)} ({taka(a.openingBalance)})</p>
              <div className="row">
                <Link className="btn s p" href={`${base}/cashbook?a=${a.id}`}>ক্যাশ বুক</Link>
                {admin && (
                  <details>
                    <summary className="btn s">সম্পাদনা</summary>
                    <form action={saveAccount.bind(null, slug, a.id)} style={{ marginTop: 10 }}>
                      <AccountFields a={a} taken={allTaken(a.id)} />
                      <div className="actions"><SubmitButton>সেভ</SubmitButton></div>
                    </form>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>

        {accs.length > 1 && (
          <form className="card" action={transfer.bind(null, slug)}>
            <h2>এক হিসাব থেকে আরেক হিসাবে</h2>
            <div className="fg">
              <label>থেকে<select name="from" required>{accs.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              <label>এ<select name="to" required defaultValue={accs.filter((a) => a.active)[1]?.id}>{accs.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              <label>টাকা<input name="amount" inputMode="numeric" required /></label>
              <label>তারিখ<input name="date" type="date" defaultValue={today} max={today} /></label>
              <label>বিবরণ<input name="note" placeholder="যেমন ব্যাংকে জমা, স্লিপ নং ১২৩" /></label>
              <label style={{ alignSelf: 'end' }}><span><input type="checkbox" name="force" value="1" /> ব্যালান্সের বেশি হলেও</span></label>
            </div>
            <p className="sm mute">যেমন দিনশেষে ক্যাশ ব্যাংকে জমা, বা বিকাশ থেকে ক্যাশ আউট। এটা আয় বা ব্যয় নয় — শুধু টাকা এক জায়গা থেকে আরেক জায়গায়।</p>
            <div className="actions"><SubmitButton>স্থানান্তর করুন</SubmitButton></div>
          </form>
        )}

        {admin && accs.length > 0 && (
          <details className="card">
            <summary><b>নতুন হিসাব যোগ করুন</b></summary>
            <form action={saveAccount.bind(null, slug, null)} style={{ marginTop: 10 }}>
              <AccountFields taken={allTaken()} />
              <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
            </form>
          </details>
        )}

        <div className="g2">
          <div className="card scroll">
            <h2>সাম্প্রতিক স্থানান্তর</h2>
            {trs.length ? (
              <table style={{ fontSize: 14 }}><tbody>
                {trs.map((t) => <tr key={t.id}><td>{bnDate(t.date)}</td><td>{name.get(t.fromAccountId)} → {name.get(t.toAccountId)}{t.note ? <><br /><small className="mute">{t.note}</small></> : null}</td><td className="r"><b>{taka(t.amount)}</b></td></tr>)}
              </tbody></table>
            ) : <p className="mute">নেই।</p>}
          </div>
          <div className="card scroll">
            <h2>দৈনিক ক্লোজিং</h2>
            {closings.length ? (
              <table style={{ fontSize: 14 }}>
                <thead><tr><th>তারিখ</th><th>হিসাব</th><th className="r">হওয়ার কথা</th><th className="r">গোনা</th><th className="r">পার্থক্য</th></tr></thead>
                <tbody>
                  {closings.map((c) => {
                    const d = c.counted - c.expected;
                    return <tr key={c.accountId + c.date}><td>{bnDate(c.date)}</td><td>{name.get(c.accountId)}</td><td className="r">{taka(c.expected)}</td><td className="r">{taka(c.counted)}</td><td className={'r' + (d ? ' bad' : ' ok')}>{d ? `${d > 0 ? '+' : '−'}${taka(Math.abs(d))}` : 'মিলেছে'}</td></tr>;
                  })}
                </tbody>
              </table>
            ) : <p className="mute">ক্যাশ বুক পাতা থেকে দিনশেষে ক্যাশ গুনে লিখুন।</p>}
            <p className="sm mute">{bn(closings.length)}টি সাম্প্রতিক</p>
          </div>
        </div>
      </main>
    </>
  );
}
