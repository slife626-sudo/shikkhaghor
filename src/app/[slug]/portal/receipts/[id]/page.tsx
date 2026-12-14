import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { payments } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { Receipt } from '@/components/Receipt';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { term } from '@/lib/terms';

export const metadata = { title: 'মানি রসিদ' };

export default async function PortalReceipt({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst, kids } = await requireGuardian(slug);
  const p = await db.query.payments.findFirst({ where: eq(payments.id, id) });
  if (!p || !kids.some((k) => k.id === p.studentId)) notFound();
  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/portal?c=${p.studentId}`}>← পোর্টাল</Link><PrintButton /></div>
      <Receipt paymentId={p.id} inst={inst} program={term(inst.type, inst.site).program} />
    </main>
  );
}
