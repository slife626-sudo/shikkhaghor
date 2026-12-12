import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { finSalaries, finStaff } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { monthLabel } from '@/lib/finance';
import { linesToText, sumLines } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { PAYMENT_METHODS } from '@/lib/terms';
import { deleteSalaryDraft, makeSalarySheet, paySalarySheet, unpay, updateSalary } from '../../actions';

export const metadata = { title: 'বেতন শিট — হিসাব কেন্দ্র' };

export default async function SalarySheet({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const today = todayBD();
  const m = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const rows = await db.select({ s: finSalaries, name: finStaff.name, designation: finStaff.designation, payAccount: finStaff.payAccount })
    .from(finSalaries).innerJoin(finStaff, eq(finStaff.id, finSalaries.staffId))
    .where(and(eq(finSalaries.institutionId, inst.id), eq(finSalaries.month, m))).orderBy(asc(finStaff.name));
  const drafts = rows.filter((r) => r.s.status === 'draft');
  const tot = rows.reduce((a, { s }) => ({ basic: a.basic + s.basic, allow: a.allow + sumLines(s.allowances), bonus: a.bonus + s.bonus, ded: a.ded + sumLines(s.deductions), net: a.net + s.net }), { basic: 0, allow: 0, bonus: 0, ded: 0, net: 0 });
  const base = `${instBase(slug)}/admin/finance`;

  return (
    <>
      <PageHead title={`বেতন শিট — ${monthLabel(m)}`} sub={`${bn(rows.length)} জন · নিট ${taka(tot.net)} · পরিশোধ বাকি ${bn(drafts.length)} জন`}><PrintButton /></PageHead>
      <main className="page">
        <FinanceNav base={base} active="/payroll" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="row noprint">
          <form className="row" action={`${base}/payroll/sheet`}>
            <label className="lb">মাস<input name="m" type="month" defaultValue={m} /></label>
            <button className="btn">দেখুন</button>
          </form>
          <form action={makeSalarySheet.bind(null, slug)} style={{ alignSelf: 'flex-end' }}>
            <input type="hidden" name="m" value={m} />
            <SubmitButton className="btn">{rows.length ? 'নতুন কর্মচারী যোগ করুন শিটে' : 'বেতন শিট তৈরি করুন'}</SubmitButton>
          </form>
          <Link className="btn" href={`${base}/payroll`} style={{ alignSelf: 'flex-end' }}>কর্মচারী তালিকা</Link>
        </div>

        <div className="card scroll">
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th className="noprint" /><th>নাম</th><th className="r">মূল</th><th className="r">ভাতা</th><th className="r">বোনাস</th><th className="r">কর্তন</th><th className="r">নিট</th><th>অবস্থা</th><th className="noprint" /></tr></thead>
              <tbody>
                {rows.map(({ s, name, designation, payAccount }) => (
                  <tr key={s.id}>
                    <td className="noprint">{s.status === 'draft' && s.net > 0 && <input type="checkbox" name="id" value={s.id} form="payform" defaultChecked aria-label={`${name} বাছাই`} />}</td>
                    <td><b>{name}</b><br /><small className="mute">{designation}{payAccount ? ` · ${payAccount}` : ''}</small></td>
                    <td className="r">{taka(s.basic)}</td>
                    <td className="r">{taka(sumLines(s.allowances))}</td>
                    <td className="r">{s.bonus ? taka(s.bonus) : '—'}</td>
                    <td className="r">{sumLines(s.deductions) ? taka(sumLines(s.deductions)) : '—'}</td>
                    <td className="r"><b>{taka(s.net)}</b></td>
                    <td>{s.status === 'paid' ? <span className="ok">পরিশোধিত<br /><small className="mute">{bnDate(s.paidOn)} · {s.method}</small></span> : <span className="warn">বাকি</span>}</td>
                    <td className="noprint" style={{ whiteSpace: 'nowrap' }}>
                      <Link className="btn s" href={`${base}/payroll/slip/${s.id}`}>পে-স্লিপ</Link>{' '}
                      {s.status === 'draft' ? (
                        <details style={{ display: 'inline-block' }}>
                          <summary className="btn s">বদলান</summary>
                          <form action={updateSalary.bind(null, slug, s.id)} className="card" style={{ position: 'absolute', zIndex: 5, right: 16, minWidth: 320 }}>
                            <input type="hidden" name="m" value={m} />
                            <label className="lb">বোনাস / উৎসব ভাতা<input name="bonus" inputMode="numeric" defaultValue={s.bonus || ''} /></label>
                            <label className="lb">এ মাসের কর্তন (প্রতি লাইনে: নাম টাকা)<textarea name="deductions" rows={4} defaultValue={linesToText(s.deductions)} placeholder={'অনুপস্থিতি 500\nঅগ্রিম ফেরত 2000'} style={{ width: '100%' }} /></label>
                            <div className="actions"><SubmitButton>সেভ</SubmitButton></div>
                          </form>
                        </details>
                      ) : (
                        <form action={unpay.bind(null, slug, s.id, m)} style={{ display: 'inline' }}><button className="btn s d" title="আয়-ব্যয় থেকেও মুছে যাবে">পরিশোধ বাতিল</button></form>
                      )}
                      {s.status === 'draft' && <> <form action={deleteSalaryDraft.bind(null, slug, s.id, m)} style={{ display: 'inline' }}><button className="btn s d">বাদ</button></form></>}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="noprint" /><td><b>মোট</b></td><td className="r"><b>{taka(tot.basic)}</b></td><td className="r"><b>{taka(tot.allow)}</b></td>
                  <td className="r"><b>{taka(tot.bonus)}</b></td><td className="r"><b>{taka(tot.ded)}</b></td><td className="r"><b>{taka(tot.net)}</b></td><td colSpan={2} />
                </tr>
              </tbody>
            </table>
          ) : <p className="empty">এ মাসের বেতন শিট তৈরি হয়নি। ওপরের বোতাম চাপলে সব কর্মরতের বেতন কাঠামো থেকে তৈরি হবে।</p>}
        </div>

        {drafts.length > 0 && (
          <form id="payform" className="card noprint" action={paySalarySheet.bind(null, slug)}>
            <h2>বাছাই করাদের বেতন পরিশোধ</h2>
            <input type="hidden" name="m" value={m} />
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <label className="lb">মাধ্যম<select name="method" defaultValue="ব্যাংক">{PAYMENT_METHODS.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="lb">তারিখ<input name="date" type="date" defaultValue={today} max={today} /></label>
              <SubmitButton>পরিশোধ করুন</SubmitButton>
            </div>
            <p className="sm mute">প্রত্যেকের জন্য "{'শিক্ষক-কর্মচারী বেতন'}" খাতে একটা ব্যয় ভাউচার তৈরি হয় — আয়-ব্যয়, ক্যাশ বুক ও বাজেটে নিজে থেকে দেখাবে।</p>
          </form>
        )}
      </main>
    </>
  );
}
