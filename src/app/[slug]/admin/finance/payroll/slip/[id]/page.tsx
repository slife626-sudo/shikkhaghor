import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { finSalaries, finStaff, finVouchers } from '@/db/schema-finance';
import { PrintButton } from '@/components/PrintButton';
import { monthLabel } from '@/lib/finance';
import { sumLines, takaInWords } from '@/lib/finance-engine';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata = { title: 'পে-স্লিপ' };

export default async function PaySlip({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst } = await requireMember(slug, ['admin']);
  const [row] = await db.select({ s: finSalaries, st: finStaff }).from(finSalaries).innerJoin(finStaff, eq(finStaff.id, finSalaries.staffId))
    .where(and(eq(finSalaries.id, id), eq(finSalaries.institutionId, inst.id)));
  if (!row) notFound();
  const { s, st } = row;
  const [v] = s.ledgerEntryId ? await db.select().from(finVouchers).where(eq(finVouchers.ledgerEntryId, s.ledgerEntryId)) : [];
  const earn = [{ label: 'মূল বেতন', amount: s.basic }, ...s.allowances, ...(s.bonus ? [{ label: 'বোনাস / উৎসব ভাতা', amount: s.bonus }] : [])];
  const n = Math.max(earn.length, s.deductions.length);

  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/finance/payroll/sheet?m=${s.month}`}>← বেতন শিট</Link><PrintButton /></div>
      <div className="paper">
        <div className="ph"><b>{inst.name}</b>{inst.address}<br /><span>বেতন বিবরণী (পে-স্লিপ) — {monthLabel(s.month)}</span></div>
        <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
          <tr><td>নাম: <b>{st.name}</b></td><td className="r">পদবি: <b>{st.designation ?? '—'}</b></td></tr>
          <tr><td>অবস্থা: <b>{s.status === 'paid' ? `পরিশোধিত ${bnDate(s.paidOn)} (${s.method})` : 'পরিশোধ বাকি'}</b></td><td className="r">{v ? <>ভাউচার: <b>{v.voucherNo}</b></> : st.payAccount ? `হিসাব: ${st.payAccount}` : ''}</td></tr>
        </tbody></table>
        <table style={{ fontSize: 14 }}>
          <thead><tr><th>আয়</th><th className="r">টাকা</th><th>কর্তন</th><th className="r">টাকা</th></tr></thead>
          <tbody>
            {Array.from({ length: n }, (_, i) => (
              <tr key={i}>
                <td>{earn[i]?.label}</td><td className="r">{earn[i] ? taka(earn[i].amount) : ''}</td>
                <td>{s.deductions[i]?.label}</td><td className="r">{s.deductions[i] ? taka(s.deductions[i].amount) : ''}</td>
              </tr>
            ))}
            <tr><td><b>মোট আয়</b></td><td className="r"><b>{taka(s.gross)}</b></td><td><b>মোট কর্তন</b></td><td className="r"><b>{taka(sumLines(s.deductions))}</b></td></tr>
          </tbody>
        </table>
        <p style={{ fontSize: 18 }}>নিট প্রাপ্য: <b>{taka(s.net)}</b></p>
        <p className="sm">কথায়: {takaInWords(s.net)}</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>গ্রহীতার সই</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>হিসাবরক্ষক</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{term(inst.type, inst.site).head}</span>
        </div>
        <p className="sm mute" style={{ marginTop: 12 }}>তৈরি: {bn(new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka' }))}</p>
      </div>
    </main>
  );
}
