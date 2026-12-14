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
import { addVoucher } from '../actions';

export const metadata = { title: 'ভাউচার — হিসাব কেন্দ্র' };
const EXPENSE = ['শিক্ষক-কর্মচারী বেতন', 'বিদ্যুৎ বিল', 'গ্যাস ও পানি', 'ইন্টারনেট ও ফোন', 'স্টেশনারি', 'মেরামত ও রক্ষণাবেক্ষণ', 'ভাড়া', 'অনুষ্ঠান', 'পরিবহন', 'হোস্টেল খরচ', 'লিল্লাহ বোর্ডিং খরচ', 'আসবাবপত্র', 'বই ও শিক্ষা উপকরণ', 'অন্যান্য'];
const INCOME = ['অনুদান', 'বই ও খাতা বিক্রি', 'হল / মাঠ ভাড়া', 'ব্যাংক মুনাফা', 'অন্যান্য'];

export default async function Vouchers({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; v?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const today = todayBD();
  const rows = await db.select({ e: ledgerEntries, v: finVouchers, who: users.name }).from(ledgerEntries)
    .leftJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
    .leftJoin(users, eq(users.id, ledgerEntries.createdBy))
    .where(and(eq(ledgerEntries.institutionId, inst.id), gte(ledgerEntries.entryDate, addDays(today, -90))))
    .orderBy(desc(ledgerEntries.entryDate), desc(ledgerEntries.createdAt)).limit(200);
  const base = `${instBase(slug)}/admin/finance`;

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
            <label>টাকা<input name="amount" inputMode="numeric" required /></label>
            <label>তারিখ<input name="date" type="date" defaultValue={today} max={today} required /></label>
            <label>মাধ্যম<select name="method">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>প্রাপক / প্রদানকারী<input name="payee" placeholder="যেমন পল্লী বিদ্যুৎ সমিতি" /></label>
            <label>বিবরণ<input name="note" placeholder="যেমন নভেম্বর মাসের বিল, মিটার নং…" /></label>
          </div>
          <p className="sm mute">ভাউচার "আয়-ব্যয়" পাতাতেও দেখায়, আর মাধ্যম অনুযায়ী ক্যাশ বুকে পড়ে। নম্বর বছরভিত্তিক: DV = ব্যয়, CV = আয়।</p>
          <div className="actions"><SubmitButton>ভাউচার তৈরি করুন</SubmitButton></div>
        </form>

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
                    <td className="sm">{v?.payee}{v?.payee && e.note ? ' · ' : ''}{e.note}</td>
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
