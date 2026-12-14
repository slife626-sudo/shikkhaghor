import { and, desc, eq, gte } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { ledgerEntries, users } from '@/db/schema';
import { finVouchers } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { addDays } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { PAYMENT_METHODS } from '@/lib/terms';
import { ImageUpload } from '@/components/ImageUpload';
import { LinesEditor } from '@/components/LinesEditor';
import { listRequests, voucherItems } from '@/lib/voucher-extra';
import { addVoucher, decideRequest } from '../actions';

export const metadata = { title: 'ভাউচার — হিসাব কেন্দ্র' };
const EXPENSE = ['শিক্ষক-কর্মচারী বেতন', 'বিদ্যুৎ বিল', 'গ্যাস ও পানি', 'ইন্টারনেট ও ফোন', 'স্টেশনারি', 'মেরামত ও রক্ষণাবেক্ষণ', 'ভাড়া', 'অনুষ্ঠান', 'পরিবহন', 'হোস্টেল খরচ', 'লিল্লাহ বোর্ডিং খরচ', 'আসবাবপত্র', 'বই ও শিক্ষা উপকরণ', 'অন্যান্য'];
const INCOME = ['অনুদান', 'বই ও খাতা বিক্রি', 'হল / মাঠ ভাড়া', 'ব্যাংক মুনাফা', 'অন্যান্য'];

export default async function Vouchers({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; v?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canEdit, canVoid, canApprove, cfg } = await permsFor(slug, ['admin', 'accountant']);
  const fo = cfg.finance;
  const today = todayBD();
  const rows = await db.select({ e: ledgerEntries, v: finVouchers, who: users.name }).from(ledgerEntries)
    .leftJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
    .leftJoin(users, eq(users.id, ledgerEntries.createdBy))
    .where(and(eq(ledgerEntries.institutionId, inst.id), gte(ledgerEntries.entryDate, addDays(today, -90))))
    .orderBy(desc(ledgerEntries.entryDate), desc(ledgerEntries.createdAt)).limit(200);
  const base = `${instBase(slug)}/admin/finance`;
  const [items, reqs] = await Promise.all([voucherItems(rows.map((r) => r.e.id)), listRequests(inst.id)]);
  const pending = reqs.filter(({ r }) => r.status === 'pending');
  const mine = reqs.filter(({ r }) => r.status !== 'pending').slice(0, 10);
  const approvalOn = fo.approval === 'all' || (fo.approval === 'accountant' && role === 'accountant');

  return (
    <>
      <PageHead title="ভাউচার" sub="নম্বরযুক্ত ব্যয় ও আয়ের ভাউচার — প্রিন্ট করে সই নেওয়া যায়" />
      <main className="page">
        <FinanceNav base={base} active="/vouchers" admin={role === 'admin'} />
        {sp.ok && <p className="alert ok">{sp.ok} {sp.v && <Link href={`${base}/vouchers/${sp.v}`}>প্রিন্ট করুন →</Link>}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card" action={addVoucher.bind(null, slug)}>
          <h2>নতুন ভাউচার</h2>
          <div className="fg">
            <label>ধরন<select name="type" defaultValue="expense"><option value="expense">ব্যয় (ডেবিট ভাউচার)</option><option value="income">আয় (ক্রেডিট ভাউচার)</option></select></label>
            <label>খাত<input name="category" list="vcats" required placeholder="তালিকা থেকে বাছুন বা লিখুন" /></label>
            <datalist id="vcats">{[...EXPENSE, ...INCOME].map((c) => <option key={c} value={c} />)}</datalist>
            {!fo.voucherLines && <label>টাকা<input name="amount" inputMode="numeric" required /></label>}
            <label>তারিখ<input name="date" type="date" defaultValue={today} max={today} required /></label>
            <label>মাধ্যম<select name="method">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>প্রাপক / প্রদানকারী<input name="payee" placeholder="যেমন পল্লী বিদ্যুৎ সমিতি" /></label>
            <label>বিবরণ<input name="note" placeholder="যেমন নভেম্বর মাসের বিল, মিটার নং…" /></label>
            {fo.voucherLines && <LinesEditor />}
            {fo.voucherPhoto && <ImageUpload slug={slug} name="photoFileId" label="বিল / রসিদের ছবি (ঐচ্ছিক)" institutionId={inst.id} />}
          </div>
          {approvalOn && !canApprove && <p className="alert" style={{ marginTop: 10 }}>অনুমোদনের ধাপ চালু — জমা দিলে আগে "আবেদন" হবে, অনুমোদন হলে ভাউচার নম্বর পাবে।</p>}
          <p className="sm mute">ভাউচার "আয়-ব্যয়" পাতাতেও দেখায়, আর মাধ্যম অনুযায়ী ক্যাশ বুকে পড়ে। নম্বর বছরভিত্তিক: DV = ব্যয়, CV = আয়।</p>
          <div className="actions"><SubmitButton>{approvalOn && !canApprove ? 'আবেদন জমা দিন' : 'ভাউচার তৈরি করুন'}</SubmitButton></div>
        </form>

        {(pending.length > 0 || mine.length > 0) && (
          <div className="card">
            <h2>খরচের আবেদন {pending.length > 0 && <span className="chip">{bn(pending.length)}টি অপেক্ষায়</span>}</h2>
            <div className="list">
              {[...pending, ...mine].map(({ r, who, url }) => (
                <div key={r.id} style={{ alignItems: 'center' }}>
                  <span>
                    <b>{r.category}</b> · {taka(r.amount)} <span className="chip">{r.status === 'pending' ? 'অপেক্ষায়' : r.status === 'approved' ? 'অনুমোদিত' : 'ফেরত'}</span><br />
                    <small className="mute">{bnDate(r.date)} · {r.method}{r.payee ? ` · ${r.payee}` : ''}{r.note ? ` · ${r.note}` : ''} · লিখেছেন {who ?? '—'}</small>
                    {r.lines.length > 0 && <small className="mute"><br />{r.lines.map((l) => `${l.label}${l.qty ? ` (${l.qty})` : ''} ৳${l.amount}`).join(' · ')}</small>}
                    {url && <><br /><a className="sm" href={url} target="_blank" rel="noopener noreferrer">বিলের ছবি</a></>}
                    {r.decisionNote && <small className="bad"><br />কারণ: {r.decisionNote}</small>}
                  </span>
                  {r.status === 'pending' && canApprove && (
                    <span className="row" style={{ flex: 'none', gap: 6 }}>
                      <form action={decideRequest.bind(null, slug, r.id, true)}><SubmitButton className="btn s p">অনুমোদন</SubmitButton></form>
                      <form action={decideRequest.bind(null, slug, r.id, false)} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <input name="reason" placeholder="ফেরতের কারণ" required minLength={3} style={{ width: 150 }} aria-label="ফেরতের কারণ" />
                        <SubmitButton className="btn s d">ফেরত</SubmitButton>
                      </form>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card scroll">
          <h2>গত ৯০ দিনের আয়-ব্যয়</h2>
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>তারিখ</th><th>ভাউচার</th><th>খাত</th><th>প্রাপক / বিবরণ</th><th>মাধ্যম</th><th className="r">টাকা</th><th>লিখেছেন</th>{(canEdit || canVoid) && <th />}</tr></thead>
              <tbody>
                {rows.map(({ e, v, who }) => (
                  <tr key={e.id} style={sp.v === e.id ? { background: 'var(--hi, #fff8d6)' } : undefined}>
                    <td style={{ whiteSpace: 'nowrap' }}>{bnDate(e.entryDate)}</td>
                    <td>{v ? <Link href={`${base}/vouchers/${e.id}`}>{v.voucherNo}</Link> : <span className="mute sm">নম্বর নেই</span>}</td>
                    <td>{e.category}</td>
                    <td className="sm">{v?.payee}{v?.payee && e.note ? ' · ' : ''}{e.note}
                      {items.get(e.id)?.lines.length ? <><br /><span className="mute">{bn(items.get(e.id)!.lines.length)}টি লাইন</span></> : null}
                      {items.get(e.id)?.fileUrl ? <> · <a href={items.get(e.id)!.fileUrl!} target="_blank" rel="noopener noreferrer">ছবি</a></> : null}</td>
                    <td>{e.method}</td>
                    <td className="r"><b className={e.type === 'income' ? 'ok' : 'bad'}>{e.type === 'income' ? '+' : '−'} {taka(e.amount)}</b></td>
                    <td className="sm">{who}</td>
                    {(canEdit || canVoid) && <td><Link className="btn s" href={`${base}/edit/ledger/${e.id}`}>সংশোধন</Link></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">নেই।</p>}
          <p className="sm mute">"নম্বর নেই" = পুরোনো "আয়-ব্যয়" পাতা থেকে লেখা। মোট {bn(rows.length)}টি।</p>
        </div>
      </main>
    </>
  );
}
