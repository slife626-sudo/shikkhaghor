import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { payments } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { Receipt } from '@/components/Receipt';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata = { title: 'মানি রসিদ' };

export default async function ReceiptPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const p = await db.query.payments.findFirst({ where: and(eq(payments.id, id), eq(payments.institutionId, inst.id)) });
  if (!p) notFound();
  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/students/${p.studentId}`}>← শিক্ষার্থীর প্রোফাইল</Link><PrintButton /></div>
      <Receipt paymentId={p.id} inst={inst} program={term(inst.type, inst.site).program} />
    </main>
  );
}
