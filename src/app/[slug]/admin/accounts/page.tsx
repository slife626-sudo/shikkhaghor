import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { ledgerEntries, payments } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { daysOfMonth } from '@/lib/attendance';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import Link from 'next/link';
import { permsFor } from '@/lib/perms-server';
import { addEntry } from './actions';

export const metadata = { title: 'আয়-ব্যয়' };

const EXPENSE_CATS = ['শিক্ষক-কর্মচারী বেতন', 'বিদ্যুৎ বিল', 'গ্যাস ও পানি', 'ইন্টারনেট ও ফোন', 'স্টেশনারি', 'মেরামত ও রক্ষণাবেক্ষণ', 'ভাড়া', 'অনুষ্ঠান', 'হোস্টেল খরচ', 'লিল্লাহ বোর্ডিং খরচ', 'অন্যান্য'];
const INCOME_CATS = ['অনুদান', 'বই ও খাতা বিক্রি', 'হল / মাঠ ভাড়া', 'অন্যান্য'];

export default async function AccountsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const today = todayBD();
  const ym = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const days = daysOfMonth(ym);
  const [from, to] = [days[0], days.at(-1)!];

  const [[fee], entries] = await Promise.all([
    db.select({ sum: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number), n: sql<number>`count(*)`.mapWith(Number) })
      .from(payments).where(and(eq(payments.institutionId, inst.id), gte(payments.paidOn, from), lte(payments.paidOn, to))),
    db.query.ledgerEntries.findMany({
      where: and(eq(ledgerEntries.institutionId, inst.id), gte(ledgerEntries.entryDate, from), lte(ledgerEntries.entryDate, to)),
      orderBy: desc(ledgerEntries.entryDate),
    }),
  ]);
  const inc = entries.filter((e) => e.type === 'income').reduce((a, e) => a + e.amount, 0);
  const exp = entries.filter((e) => e.type === 'expense').reduce((a, e) => a + e.amount, 0);
  const cats = new Map<string, number>();
  entries.filter((e) => e.type === 'expense').forEach((e) => cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount));
  const ce = [...cats].sort((a, b) => b[1] - a[1]);
  const cm = Math.max(1, ...ce.map((c) => c[1]));
  const [y, m] = ym.split('-').map(Number);
  const base = `${instBase(slug)}/admin/accounts`;

  return (
    <>
      <PageHead title="আয়-ব্যয়" sub={`${MONTHS[m - 1]} ${bn(y)}`} />
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row" action={base}>
          <label className="lb">মাস<input name="m" type="month" defaultValue={ym} max={today.slice(0, 7)} /></label>
          <button className="btn">দেখুন</button>
        </form>
        <div className="tiles">
          <div className="tile"><span>মোট আয়</span><b className="ok">{taka(fee.sum + inc)}</b><span>ফি থেকে {taka(fee.sum)} ({bn(fee.n)}টি রসিদ)</span></div>
          <div className="tile"><span>মোট ব্যয়</span><b className="bad">{taka(exp)}</b><span>{bn(entries.filter((e) => e.type === 'expense').length)}টি ভাউচার</span></div>
          <div className="tile hi"><span>উদ্বৃত্ত</span><b>{taka(fee.sum + inc - exp)}</b><span>{MONTHS[m - 1]} মাস</span></div>
        </div>

        <form action={addEntry.bind(null, slug)} className="card">
          <h2>নতুন আয় বা ব্যয়</h2>
          <div className="fg">
            <label>ধরন<select name="type" defaultValue="expense"><option value="expense">ব্যয়</option><option value="income">আয় (ফি ছাড়া)</option></select></label>
            <label>খাত<input name="category" list="cats" required placeholder="তালিকা থেকে বাছুন বা লিখুন" /></label>
            <datalist id="cats">{[...EXPENSE_CATS, ...INCOME_CATS].map((c) => <option key={c} value={c} />)}</datalist>
            <label>টাকা<input name="amount" type="number" min={1} required /></label>
            <label>তারিখ<input name="entryDate" type="date" max={today} defaultValue={today} required /></label>
            <label>মাধ্যম<select name="method"><option>ক্যাশ</option><option>ব্যাংক</option><option>বিকাশ</option><option>নগদ</option></select></label>
            <label>বিবরণ<input name="note" placeholder="যেমন নভেম্বর মাসের বিল" /></label>
          </div>
          <div className="actions"><SubmitButton>সেভ করুন</SubmitButton></div>
        </form>

        <div className="g2">
          <div className="card">
            <h2>খাতভিত্তিক ব্যয়</h2>
            {ce.map(([c, a]) => (
              <div key={c} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,10em) minmax(0,1fr) auto', gap: 10, alignItems: 'center', marginBottom: 6, fontSize: 14 }}>
                <span>{c}</span><div className="progress" style={{ height: 12 }}><i style={{ width: `${(a / cm) * 100}%` }} /></div><b>{taka(a)}</b>
              </div>
            ))}
            {!ce.length && <p className="mute">এ মাসে কোনো ব্যয় লেখা হয়নি।</p>}
          </div>
          <div className="card">
            <h2>লেনদেন</h2>
            <div className="list">
              <div><span>ফি আদায় ({bn(fee.n)}টি রসিদ)</span><b className="ok">+ {taka(fee.sum)}</b></div>
              {entries.map((e) => (
                <div key={e.id}>
                  <span>{e.category}<br /><small className="mute">{bnDate(e.entryDate)} · {e.method}{e.note ? ` · ${e.note}` : ''}</small></span>
                  <span style={{ textAlign: 'end' }}>
                    <b className={e.type === 'income' ? 'ok' : 'bad'}>{e.type === 'income' ? '+' : '−'} {taka(e.amount)}</b><br />
                    {(canEdit || canVoid) && <Link className="btn s" style={{ minHeight: 28 }} href={`${instBase(slug)}/admin/finance/edit/ledger/${e.id}?back=${encodeURIComponent(`${base}?m=${ym}`)}`}>সংশোধন / বাতিল</Link>}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
