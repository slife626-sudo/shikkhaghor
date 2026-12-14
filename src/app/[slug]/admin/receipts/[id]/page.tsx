import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { payments } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { Receipt } from '@/components/Receipt';
import { ShareButtons } from '@/components/ShareButtons';
import { shareFor } from '@/lib/share';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { term } from '@/lib/terms';

export const metadata = { title: 'মানি রসিদ' };

export default async function ReceiptPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const p = await db.query.payments.findFirst({ where: and(eq(payments.id, id), eq(payments.institutionId, inst.id)) });
  if (!p) notFound();
  const share = await shareFor(inst, 'p', p.id);
  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/students/${p.studentId}`}>← শিক্ষার্থীর প্রোফাইল</Link><PrintButton />{share && <ShareButtons doc={share.doc} phone={share.phone} link={share.link} />}{(canEdit || canVoid) && <Link className="btn" href={`${instBase(slug)}/admin/finance/edit/payment/${p.id}`}>সংশোধন / বাতিল</Link>}</div>
      <Receipt paymentId={p.id} inst={inst} program={term(inst.type, inst.site).program} />
    </main>
  );
}
