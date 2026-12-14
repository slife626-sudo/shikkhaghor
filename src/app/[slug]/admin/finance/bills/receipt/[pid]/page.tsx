import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { ShareButtons } from '@/components/ShareButtons';
import { loadBillPayment } from '@/lib/bills';
import { takaInWords } from '@/lib/finance-engine';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { shareFor } from '@/lib/share';

export const metadata = { title: 'বিলের রসিদ' };

export default async function BillReceipt({ params }: { params: Promise<{ slug: string; pid: string }> }) {
  const { slug, pid } = await params;
  const { inst } = await permsFor(slug, ['admin', 'accountant']);
  const r = await loadBillPayment(inst.id, pid);
  if (!r) notFound();
  const { x, b, p, who } = r;
  const share = await shareFor(inst, 'r', x.id);
  return (
    <main className="page">
      <div className="row noprint">
        <Link className="btn" href={`${instBase(slug)}/admin/finance/bills/${b.id}`}>← বিল {b.billNo}</Link>
        <PrintButton />
        {share && <ShareButtons doc={share.doc} phone={share.phone} link={share.link} />}
      </div>
      <div className="paper" style={{ position: 'relative' }}>
        {x.voidedAt && <div aria-hidden="true" style={{ position: 'absolute', top: '40%', left: 0, right: 0, textAlign: 'center', transform: 'rotate(-12deg)', fontSize: 56, fontWeight: 700, color: 'rgba(200,0,0,.35)', pointerEvents: 'none' }}>বাতিল</div>}
        <div className="ph"><b>{inst.name}</b>{inst.address}{inst.phone ? ` · ফোন ${bn(inst.phone)}` : ''}<br /><span>মানি রসিদ</span></div>
        <table style={{ fontSize: 15 }}><tbody>
          <tr><td>রসিদ নং: <b>{x.receiptNo}</b></td><td className="r">তারিখ: <b>{bnDate(x.paidOn)}</b></td></tr>
          <tr><td colSpan={2}>প্রদানকারী: <b>{p.name}</b>{p.phone ? ` · ${bn(p.phone)}` : ''}</td></tr>
          <tr><td>বিল: <b>{b.billNo}</b> · {b.category}</td><td className="r">মাধ্যম: <b>{x.method}{x.trxId ? ` · ${x.trxId}` : ''}</b></td></tr>
          <tr><td colSpan={2} style={{ fontSize: 20 }}>পরিমাণ: <b>{taka(x.amount)}</b></td></tr>
          <tr><td colSpan={2} className="sm">কথায়: {takaInWords(x.amount)}</td></tr>
          {x.note && <tr><td colSpan={2}>নোট: {x.note}</td></tr>}
        </tbody></table>
        <p className="sm">বিলের বকেয়া: <b>{taka(Math.max(0, b.amount - b.paid))}</b></p>
        {x.voidedAt && <p className="sm bad">এই রসিদ বাতিল — কারণ: {x.voidReason}</p>}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>প্রদানকারী</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>আদায়কারী{who ? ` (${who})` : ''}</span>
        </div>
      </div>
    </main>
  );
}
