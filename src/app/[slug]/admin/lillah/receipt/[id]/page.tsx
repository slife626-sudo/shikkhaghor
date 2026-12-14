import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { donations } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { ShareButtons } from '@/components/ShareButtons';
import { shareFor } from '@/lib/share';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'দানের রসিদ' };
const FUND = { lillah: 'লিল্লাহ বোর্ডিং', zakat: 'যাকাত', sadaqah: 'সদকা', general: 'সাধারণ দান' } as const;

export default async function DonationReceipt({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const d = await db.query.donations.findFirst({ where: and(eq(donations.id, id), eq(donations.institutionId, inst.id)), with: { donor: true } });
  if (!d) notFound();
  const share = await shareFor(inst, 'd', d.id);
  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/lillah`}>← লিল্লাহ বোর্ডিং</Link><PrintButton />{share && <ShareButtons doc={share.doc} phone={share.phone} link={share.link} />}</div>
      <div className="paper">
        <div className="ph"><b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${bn(inst.eiin)}` : ''}<br /><span>দানের রসিদ</span></div>
        <table style={{ fontSize: 15 }}><tbody>
          <tr><td>রসিদ নং: <b>{d.receiptNo}</b></td><td className="r">তারিখ: <b>{bnDate(d.receivedOn)}</b></td></tr>
          <tr><td colSpan={2}>দাতা: <b>{d.donorName}</b>{d.donor?.phone ? ` · ${bn(d.donor.phone)}` : ''}</td></tr>
          <tr><td>তহবিল: <b>{FUND[d.fund]}</b></td><td className="r">মাধ্যম: <b>{d.method}{d.trxId ? ` · ${d.trxId}` : ''}</b></td></tr>
          <tr><td colSpan={2} style={{ fontSize: 20 }}>পরিমাণ: <b>{taka(d.amount)}</b></td></tr>
          {d.note && <tr><td colSpan={2}>নোট: {d.note}</td></tr>}
        </tbody></table>
        <p style={{ marginTop: 16 }}>জাযাকাল্লাহু খাইরান। আপনার দান প্রতিষ্ঠানের {FUND[d.fund]} তহবিলে জমা হয়েছে।</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>দাতা</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>গ্রহণকারী</span>
        </div>
      </div>
    </main>
  );
}
