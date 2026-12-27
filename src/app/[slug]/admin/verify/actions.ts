'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { paymentReports } from '@/db/schema';
import { collectPayment, dueInvoices } from '@/lib/fees';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

export async function acceptReport(slug: string, id: string) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  let error = '', paymentId = '', extra = 0;
  // আগে "গ্রহণ" চিহ্ন দিয়ে নিই — দুজন একসাথে চাপলেও একবারই রসিদ হবে
  const [r] = await db.update(paymentReports).set({ status: 'accepted', reviewedBy: session.uid })
    .where(and(eq(paymentReports.id, id), eq(paymentReports.institutionId, inst.id), eq(paymentReports.status, 'pending'))).returning();
  try {
    if (!r) throw new UserError('এটা আগেই যাচাই করা হয়েছে');
    const due = await dueInvoices(inst.id, r.studentId);
    if (!due.length) throw new UserError('এই শিক্ষার্থীর এখন কোনো বকেয়া নেই');
    const p = await collectPayment({
      institutionId: inst.id, studentId: r.studentId, invoiceIds: due.map((i) => i.id), amount: r.amount,
      method: r.method, trxId: r.trxId, note: 'অভিভাবকের মোবাইল পেমেন্ট', userId: session.uid, extra: 'spread',
    });
    paymentId = p.id;
    extra = p.extra;
    await db.update(paymentReports).set({ paymentId: p.id }).where(eq(paymentReports.id, r.id));
  } catch (e) {
    error = errorText(e);
    if (r) await db.update(paymentReports).set({ status: 'pending', reviewedBy: null }).where(eq(paymentReports.id, r.id));
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/verify?` + (error ? 'e=' + encodeURIComponent(error) : `ok=accepted&r=${paymentId}${extra > 0 ? `&x=${extra}` : ''}`));
}

export async function rejectReport(slug: string, id: string) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  await db.update(paymentReports).set({ status: 'rejected', reviewedBy: session.uid })
    .where(and(eq(paymentReports.id, id), eq(paymentReports.institutionId, inst.id), eq(paymentReports.status, 'pending')));
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/verify?ok=rejected`);
}
