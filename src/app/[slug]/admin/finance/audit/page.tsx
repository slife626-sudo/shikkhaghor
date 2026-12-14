import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { finAudit } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { bn, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'অডিট — হিসাব কেন্দ্র' };

const LABEL: Record<string, string> = {
  'head-add': 'খাত যোগ', 'head-edit': 'খাত বদল', 'head-toggle': 'খাত চালু/বন্ধ', 'head-delete': 'খাত মোছা', 'head-amounts': 'শ্রেণিভিত্তিক টাকা',
  generate: 'ইনভয়েস তৈরি', 'late-fine': 'বিলম্ব ফি', 'concession-add': 'ছাড় যোগ', 'concession-end': 'ছাড় বন্ধ',
  waive: 'মওকুফ', void: 'রসিদ বাতিল', 'accounts-setup': 'হিসাব খোলা', 'account-add': 'হিসাব যোগ', 'account-edit': 'হিসাব বদল',
  transfer: 'স্থানান্তর', closing: 'দৈনিক ক্লোজিং', voucher: 'ভাউচার', budget: 'বাজেট', 'staff-add': 'কর্মচারী যোগ', 'staff-edit': 'কর্মচারী বদল',
  'salary-sheet': 'বেতন শিট', 'salary-edit': 'বেতন বদল', 'salary-pay': 'বেতন পরিশোধ', 'salary-unpay': 'বেতন পরিশোধ বাতিল',
  'edit-ledger': 'আয়-ব্যয়/ভাউচার সংশোধন', 'edit-transfer': 'স্থানান্তর সংশোধন', 'edit-donation': 'দান সংশোধন', 'edit-payment': 'রসিদ সংশোধন',
  trash: 'লেনদেন বাতিল', restore: 'বাতিল থেকে ফেরত', unvoid: 'রসিদ ফেরত',
  'voucher-request': 'খরচের আবেদন', 'voucher-approve': 'খরচ অনুমোদন', 'voucher-reject': 'খরচের আবেদন ফেরত',
  bill: 'বিল তৈরি', 'bill-pay': 'বিলের আদায়', 'bill-void': 'বিলের রসিদ বাতিল', 'bill-cancel': 'বিল বাতিল',
};

function detailText(action: string, d: Record<string, unknown>) {
  const n = (k: string) => (typeof d[k] === 'number' ? taka(d[k] as number) : '');
  switch (action) {
    case 'generate': return `${d.head} (${d.period}) — ${bn(String(d.created))}টি`;
    case 'late-fine': return `${bn(String(d.created))}টি`;
    case 'waive': return `${d.label} — ${n('amount')}`;
    case 'void': return `${d.receiptNo} — ${n('amount')}`;
    case 'transfer': return `${d.from} → ${d.to} ${n('amount')}`;
    case 'closing': return `${d.account}: হওয়ার কথা ${n('expected')}, গোনা ${n('counted')}`;
    case 'voucher': return `${d.voucherNo} · ${d.category} ${n('amount')}`;
    case 'concession-add': return `${d.student} — ${d.mode === 'pct' ? `${bn(String(d.value))}%` : n('value')}`;
    case 'salary-pay': return `${bn(String(d.count))} জন · ${d.method}`;
    case 'salary-sheet': return `${d.month} — ${bn(String(d.created))} জন`;
    case 'edit-ledger': case 'edit-transfer': case 'edit-donation': case 'edit-payment': return String(d.ref ?? '');
    case 'trash': case 'restore': return `${d.label} — ${n('amount')}`;
    case 'unvoid': return `${d.receiptNo} — ${n('amount')}`;
    case 'voucher-request': case 'voucher-reject': return `${d.category} ${n('amount')}`;
    case 'voucher-approve': return `${d.voucherNo} · ${d.category} ${n('amount')}`;
    case 'bill': case 'bill-cancel': return `${d.billNo} — ${n('amount')}`;
    case 'bill-pay': case 'bill-void': return `${d.billNo} · ${d.receiptNo} — ${n('amount')}`;
    default: return typeof d.name === 'string' ? d.name : '';
  }
}

export default async function Audit({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ a?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const rows = await db.select({ a: finAudit, who: users.name }).from(finAudit).leftJoin(users, eq(users.id, finAudit.userId))
    .where(and(eq(finAudit.institutionId, inst.id), sp.a && sp.a in LABEL ? eq(finAudit.action, sp.a) : undefined))
    .orderBy(desc(finAudit.createdAt)).limit(300);
  const base = `${instBase(slug)}/admin/finance`;

  return (
    <>
      <PageHead title="হিসাব কেন্দ্রের অডিট লগ" sub="কে, কখন, কী করেছেন — মোছা যায় না" />
      <main className="page">
        <FinanceNav base={base} active="/audit" admin />
        <form className="card row" action={`${base}/audit`}>
          <label className="lb">কাজ<select name="a" defaultValue={sp.a ?? ''}><option value="">সব</option>{Object.entries(LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button className="btn">দেখুন</button>
        </form>
        <div className="card scroll">
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>সময়</th><th>কে</th><th>কাজ</th><th>বিস্তারিত</th><th>কারণ / নোট</th></tr></thead>
              <tbody>
                {rows.map(({ a, who }) => (
                  <tr key={a.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{bn(a.createdAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'short', timeStyle: 'short' }))}</td>
                    <td>{who ?? '—'}</td>
                    <td>{LABEL[a.action] ?? a.action}</td>
                    <td className="sm">{detailText(a.action, a.detail)}</td>
                    <td className="sm">{a.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">এখনো কিছু নেই।</p>}
          <p className="sm mute">সর্বশেষ ৩০০টি।</p>
        </div>
      </main>
    </>
  );
}
