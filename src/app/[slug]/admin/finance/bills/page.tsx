import Link from 'next/link';
import { FinanceNav } from '@/components/FinanceNav';
import { LinesEditor } from '@/components/LinesEditor';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import type { BillStatus } from '@/db/schema-finance';
import { listBills, parties } from '@/lib/bills';
import { pathEnabled } from '@/lib/config';
import { isMissingTable } from '@/lib/db-ready';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { addBill } from './actions';

export const metadata = { title: 'অন্যদের বিল — হিসাব কেন্দ্র' };
const INCOME = ['হল / মাঠ ভাড়া', 'দোকান ভাড়া', 'বই ও খাতা বিক্রি', 'পোশাক বিক্রি', 'পরিবহন', 'অনুদান', 'অন্যান্য'];
const ST: Record<BillStatus, string> = { open: 'বকেয়া', paid: 'পরিশোধিত', cancelled: 'বাতিল' };

export default async function Bills({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, cfg } = await permsFor(slug, ['admin', 'accountant']);
  const base = `${instBase(slug)}/admin/finance`;
  const status = (['open', 'paid', 'cancelled'] as const).find((x) => x === sp.s);
  let rows: Awaited<ReturnType<typeof listBills>> = [], ps: Awaited<ReturnType<typeof parties>> = [];
  try { [rows, ps] = await Promise.all([listBills(inst.id, status), parties(inst.id)]); } catch (e) {
    if (isMissingTable(e)) return <SetupNeeded title="অন্যদের বিল" file="neon-update-8.sql" missing={['fin_parties', 'fin_bills', 'fin_bill_payments']} />;
    throw e;
  }
  const today = todayBD();
  const open = rows.filter((r) => r.b.status === 'open');
  const dueTotal = open.reduce((a, r) => a + r.b.amount - r.b.paid, 0);

  return (
    <>
      <PageHead title="অন্যদের বিল" sub="হল/দোকান ভাড়া, বই বিক্রি — শিক্ষার্থী ছাড়া যে কারও কাছে পাওনা" />
      <main className="page">
        <FinanceNav base={base} active="/bills" admin={role === 'admin'} />
        {!pathEnabled(cfg, '/finance/bills') && <p className="alert">এই অংশ কনফিগারেশন → মডিউল থেকে বন্ধ — মেনুতে দেখায় না।</p>}
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="tiles">
          <div className="tile"><span>বকেয়া বিল</span><b>{bn(open.length)}টি</b></div>
          <div className="tile"><span>মোট বকেয়া</span><b className={dueTotal ? 'bad' : 'ok'}>{taka(dueTotal)}</b></div>
        </div>

        <details className="card" open={!rows.length}>
          <summary><b>নতুন বিল</b></summary>
          <form action={addBill.bind(null, slug)} style={{ marginTop: 12 }}>
            <div className="fg">
              <label>যাঁর নামে<select name="partyId" defaultValue="new">
                <option value="new">+ নতুন (নিচে নাম লিখুন)</option>
                {ps.map((p) => <option key={p.id} value={p.id}>{p.name}{p.phone ? ` · ${bn(p.phone)}` : ''}</option>)}
              </select></label>
              <label>নতুন হলে নাম<input name="partyName" placeholder="যেমন: রহমান স্টোর / জনাব করিম" /></label>
              <label>মোবাইল (WhatsApp)<input name="phone" inputMode="tel" placeholder="০১…" /></label>
              <label>ঠিকানা<input name="address" /></label>
              <label>আয়ের খাত<input name="category" list="bcats" required placeholder="তালিকা থেকে বাছুন বা লিখুন" /></label>
              <datalist id="bcats">{INCOME.map((c) => <option key={c} value={c} />)}</datalist>
              <label>বিলের তারিখ<input name="date" type="date" defaultValue={today} required /></label>
              <label>পরিশোধের শেষ তারিখ<input name="dueDate" type="date" /></label>
              <label>নোট<input name="note" placeholder="যেমন: ডিসেম্বর মাসের ভাড়া" /></label>
              <LinesEditor labelPlaceholder="যেমন: মিলনায়তন ভাড়া (৬ ঘণ্টা)" />
            </div>
            <p className="sm mute">বিল দিলে পাওনা হিসেবে থাকে; টাকা আদায় হলে রসিদ হয়, আর তখনই আয়-ব্যয়, ক্যাশ বুক ও রিপোর্টে পড়ে।</p>
            <div className="actions"><SubmitButton>বিল তৈরি করুন</SubmitButton></div>
          </form>
        </details>

        <div className="card scroll">
          <div className="hd">
            <h2>বিলের তালিকা</h2>
            <nav className="row" style={{ flex: 'none', gap: 6 }} aria-label="অবস্থা">
              <Link className={'btn s' + (!status ? ' p' : '')} href={`${base}/bills`}>সব</Link>
              {(['open', 'paid', 'cancelled'] as const).map((k) => <Link key={k} className={'btn s' + (status === k ? ' p' : '')} href={`${base}/bills?s=${k}`}>{ST[k]}</Link>)}
            </nav>
          </div>
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>বিল নং</th><th>তারিখ</th><th>যাঁর নামে</th><th>খাত</th><th className="r">মোট</th><th className="r">বকেয়া</th><th>অবস্থা</th></tr></thead>
              <tbody>
                {rows.map(({ b, party }) => (
                  <tr key={b.id}>
                    <td><Link href={`${base}/bills/${b.id}`}>{b.billNo}</Link></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{bnDate(b.date)}{b.status === 'open' && b.dueDate && b.dueDate < today ? <><br /><small className="bad">মেয়াদ পেরিয়েছে</small></> : null}</td>
                    <td>{party}</td>
                    <td className="sm">{b.category}</td>
                    <td className="r">{taka(b.amount)}</td>
                    <td className="r"><b className={b.status === 'open' ? 'bad' : ''}>{b.status === 'cancelled' ? '—' : taka(b.amount - b.paid)}</b></td>
                    <td><span className="chip">{ST[b.status]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">কোনো বিল নেই।</p>}
        </div>
      </main>
    </>
  );
}
