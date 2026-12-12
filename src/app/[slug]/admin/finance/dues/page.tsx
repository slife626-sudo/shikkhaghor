import Link from 'next/link';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { AGING, AGING_LABEL, agingBucket, daysBetween, type AgingBucket } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { openDues } from '@/lib/finance';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'বকেয়া — হিসাব কেন্দ্র' };

export default async function Dues({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string; b?: string; min?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const rows = await openDues(inst.id);

  // শ্রেণি × বয়স
  const classOrder = new Map<string, { name: string; order: number }>();
  const matrix = new Map<string, Record<AgingBucket, number>>();
  const zero = () => Object.fromEntries(AGING.map((a) => [a, 0])) as Record<AgingBucket, number>;
  const totals = zero();
  for (const r of rows) {
    const due = r.inv.amount - r.inv.paid, b = agingBucket(r.inv.dueDate, today);
    classOrder.set(r.classId, { name: r.cls, order: r.order });
    const m = matrix.get(r.classId) ?? zero();
    m[b] += due; totals[b] += due;
    matrix.set(r.classId, m);
  }
  const grand = AGING.reduce((a, k) => a + totals[k], 0);

  // শিক্ষার্থীভিত্তিক
  type Def = { sid: string; name: string; roll: number; code: string; classId: string; cls: string; sec: string; guardian: string; phone: string; due: number; overdue: number; oldest: string; items: number };
  const by = new Map<string, Def>();
  for (const r of rows) {
    const due = r.inv.amount - r.inv.paid;
    const d = by.get(r.sid) ?? { sid: r.sid, name: r.name, roll: r.roll, code: r.code, classId: r.classId, cls: r.cls, sec: r.sec, guardian: r.guardian, phone: r.phone, due: 0, overdue: 0, oldest: r.inv.dueDate, items: 0 };
    d.due += due; d.items++;
    if (r.inv.dueDate < today) d.overdue += due;
    if (r.inv.dueDate < d.oldest) d.oldest = r.inv.dueDate;
    by.set(r.sid, d);
  }
  const minAge = sp.b && (AGING as readonly string[]).includes(sp.b) ? AGING.indexOf(sp.b as AgingBucket) : 0;
  const min = Number(sp.min ?? 0) || 0;
  const list = [...by.values()]
    .filter((d) => (!sp.c || d.classId === sp.c) && d.due >= min && AGING.indexOf(agingBucket(d.oldest, today)) >= minAge)
    .sort((a, b) => b.due - a.due);
  const classes_ = [...classOrder].sort((a, b) => a[1].order - b[1].order);
  const base = `${instBase(slug)}/admin/finance`;
  const q = new URLSearchParams({ ...(sp.c ? { c: sp.c } : {}), ...(sp.b ? { b: sp.b } : {}), ...(min ? { min: String(min) } : {}) }).toString();

  return (
    <>
      <PageHead title="বকেয়া বিশ্লেষণ" sub={`মোট ${taka(grand)} · ${bn(by.size)} জন`}>
        <a className="btn" href={`${base}/export?type=dues&${q}`}>Excel (CSV)</a>
        <PrintButton />
      </PageHead>
      <main className="page">
        <FinanceNav base={base} active="/dues" admin={role === 'admin'} />

        <div className="card scroll">
          <h2>শ্রেণিভিত্তিক — কত দিন ধরে বাকি</h2>
          <table style={{ fontSize: 14 }}>
            <thead><tr><th>শ্রেণি</th>{AGING.map((a) => <th key={a} className="r">{AGING_LABEL[a]}</th>)}<th className="r">মোট</th></tr></thead>
            <tbody>
              {classes_.map(([id, c]) => {
                const m = matrix.get(id)!;
                return (
                  <tr key={id}>
                    <td><Link href={`${base}/dues?c=${id}`}>{c.name}</Link></td>
                    {AGING.map((a) => <td key={a} className={'r' + (a === 'd90p' && m[a] ? ' bad' : '')}>{m[a] ? taka(m[a]) : '—'}</td>)}
                    <td className="r"><b>{taka(AGING.reduce((s, a) => s + m[a], 0))}</b></td>
                  </tr>
                );
              })}
              <tr><td><b>মোট</b></td>{AGING.map((a) => <td key={a} className="r"><b>{taka(totals[a])}</b></td>)}<td className="r"><b>{taka(grand)}</b></td></tr>
            </tbody>
          </table>
          <p className="sm mute">প্রতিটি ইনভয়েসের শেষ তারিখ থেকে আজ পর্যন্ত দিন গুনে। "মেয়াদ পেরোয়নি" = আগাম তৈরি ইনভয়েস।</p>
        </div>

        <form className="card row noprint" action={`${base}/dues`}>
          <label className="lb">শ্রেণি<select name="c" defaultValue={sp.c ?? ''}><option value="">সব</option>{classes_.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}</select></label>
          <label className="lb">সবচেয়ে পুরোনো বাকি<select name="b" defaultValue={sp.b ?? ''}><option value="">যেকোনো</option>{AGING.slice(1).map((a) => <option key={a} value={a}>{AGING_LABEL[a]} বা বেশি</option>)}</select></label>
          <label className="lb">সর্বনিম্ন বকেয়া (৳)<input name="min" inputMode="numeric" defaultValue={min || ''} /></label>
          <button className="btn">দেখুন</button>
        </form>

        <div className="card scroll">
          <h2>বকেয়াদার ({bn(list.length)} জন · {taka(list.reduce((a, d) => a + d.due, 0))})</h2>
          {list.length ? (
            <table className="stack" style={{ fontSize: 14 }}>
              <thead><tr><th>নাম</th><th>শ্রেণি</th><th>অভিভাবক</th><th className="r">বকেয়া</th><th className="r">মেয়াদোত্তীর্ণ</th><th>সবচেয়ে পুরোনো</th><th className="noprint" /></tr></thead>
              <tbody>
                {list.map((d) => (
                  <tr key={d.sid}>
                    <td data-l="নাম"><b>{d.name}</b><br /><small className="mute">আইডি {bn(d.code)}</small></td>
                    <td data-l="শ্রেণি">{d.cls} · {d.sec} · রোল {bn(d.roll)}</td>
                    <td data-l="অভিভাবক">{d.guardian}<br /><a href={`tel:${d.phone}`}>{bn(d.phone)}</a></td>
                    <td data-l="বকেয়া" className="r"><b>{taka(d.due)}</b><br /><small className="mute">{bn(d.items)}টি খাত</small></td>
                    <td data-l="মেয়াদোত্তীর্ণ" className="r bad">{d.overdue ? taka(d.overdue) : '—'}</td>
                    <td data-l="পুরোনো" className="sm">{bnDate(d.oldest)}<br /><small className="mute">{daysBetween(d.oldest, today) > 0 ? `${bn(daysBetween(d.oldest, today))} দিন` : ''}</small></td>
                    <td className="noprint"><Link className="btn s" href={`${base}/statement/${d.sid}`}>হিসাব</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">এই শর্তে কোনো বকেয়া নেই।</p>}
          <p className="sm mute noprint">CSV-তে অভিভাবকের ফোন ও বকেয়ার পরিমাণসহ একটা "বার্তা" কলাম থাকে — SMS কোম্পানির বাল্ক SMS প্যানেলে সরাসরি তোলা যায়।</p>
        </div>
      </main>
    </>
  );
}
