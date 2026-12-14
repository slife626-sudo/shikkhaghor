import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { ledgerEntries, users } from '@/db/schema';
import { finVouchers } from '@/db/schema-finance';
import { PrintButton } from '@/components/PrintButton';
import { ShareButtons } from '@/components/ShareButtons';
import { shareFor } from '@/lib/share';
import { takaInWords } from '@/lib/finance-engine';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { term } from '@/lib/terms';
import { voucherItems } from '@/lib/voucher-extra';

export const metadata = { title: 'ভাউচার' };

export default async function VoucherPrint({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const [row] = await db.select({ e: ledgerEntries, v: finVouchers, who: users.name }).from(ledgerEntries)
    .innerJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
    .leftJoin(users, eq(users.id, ledgerEntries.createdBy))
    .where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.institutionId, inst.id)));
  if (!row) notFound();
  const { e, v, who } = row;
  const it = (await voucherItems([e.id])).get(e.id);
  const lines = it?.lines ?? [];
  const share = await shareFor(inst, 'v', e.id);
  const debit = e.type === 'expense';

  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/finance/vouchers`}>← ভাউচার</Link><PrintButton />{share && <ShareButtons doc={share.doc} phone={share.phone} link={share.link} />}{(canEdit || canVoid) && <Link className="btn" href={`${instBase(slug)}/admin/finance/edit/ledger/${id}`}>সংশোধন / বাতিল</Link>}</div>
      <div className="paper">
        <div className="ph"><b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${bn(inst.eiin)}` : ''}<br /><span>{debit ? 'ডেবিট ভাউচার (ব্যয়)' : 'ক্রেডিট ভাউচার (আয়)'}</span></div>
        <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
          <tr><td>ভাউচার নং: <b>{v.voucherNo}</b></td><td className="r">তারিখ: <b>{bnDate(e.entryDate)}</b></td></tr>
          <tr><td colSpan={2}>{debit ? 'প্রাপক' : 'প্রদানকারী'}: <b>{v.payee ?? '—'}</b></td></tr>
        </tbody></table>
        <table>
          <thead><tr><th>খাত</th><th>বিবরণ</th><th className="r">টাকা</th></tr></thead>
          <tbody>
            {lines.length ? lines.map((l, i) => (
              <tr key={i}><td>{i === 0 ? e.category : ''}</td><td>{l.label}{l.qty ? ` — ${l.qty}` : ''}</td><td className="r">{taka(l.amount)}</td></tr>
            )) : <tr><td>{e.category}</td><td>{e.note}</td><td className="r">{taka(e.amount)}</td></tr>}
            {lines.length > 0 && e.note && <tr><td /><td className="sm">{e.note}</td><td /></tr>}
            <tr><td colSpan={2}><b>মোট ({e.method})</b></td><td className="r"><b>{taka(e.amount)}</b></td></tr>
          </tbody>
        </table>
        <p className="sm">কথায়: <b>{takaInWords(e.amount)}</b></p>
        {it?.fileUrl && <p className="sm noprint">বিল / রসিদের ছবি: <a href={it.fileUrl} target="_blank" rel="noopener noreferrer">দেখুন</a></p>}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, fontSize: 14, gap: 12 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>প্রস্তুতকারী{who ? ` (${who})` : ''}</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>হিসাবরক্ষক</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{debit ? 'গ্রহীতা' : 'প্রদানকারী'}</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{term(inst.type, inst.site).head}</span>
        </div>
      </div>
    </main>
  );
}
