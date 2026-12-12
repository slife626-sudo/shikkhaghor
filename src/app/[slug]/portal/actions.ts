'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { invoices, paymentReports } from '@/db/schema';
import { normalizePhone } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { errorText, UserError } from '@/lib/users';

/** অভিভাবক বিকাশ/নগদে টাকা পাঠিয়ে TrxID জমা দেন — হিসাবরক্ষক "পেমেন্ট যাচাই" পাতায় মিলিয়ে গ্রহণ করেন */
export async function reportPayment(slug: string, studentId: string, fd: FormData) {
  const { inst, kids } = await requireGuardian(slug);
  const back = `${instBase(slug)}/portal?c=${studentId}`;
  let error = '';
  try {
    if (!kids.some((k) => k.id === studentId)) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
    const p = z.object({
      method: z.enum(['বিকাশ', 'নগদ', 'রকেট']),
      amount: z.coerce.number().int().positive('টাকার পরিমাণ দিন'),
      trxId: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,30}$/, 'TrxID-তে শুধু ইংরেজি অক্ষর ও সংখ্যা থাকে (৬–৩০টা)'),
      payerPhone: z.string().optional(),
    }).parse(Object.fromEntries(fd));
    const [{ due }] = await db.select({ due: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number) })
      .from(invoices).where(eq(invoices.studentId, studentId));
    if (p.amount > due) throw new UserError('বকেয়ার চেয়ে বেশি টাকা দেখানো যাবে না');
    const exists = await db.query.paymentReports.findFirst({ where: and(eq(paymentReports.institutionId, inst.id), eq(paymentReports.trxId, p.trxId)) });
    if (exists) throw new UserError('এই TrxID আগেই জমা দেওয়া হয়েছে');
    await db.insert(paymentReports).values({
      institutionId: inst.id, studentId, amount: p.amount, method: p.method, trxId: p.trxId,
      payerPhone: p.payerPhone ? normalizePhone(p.payerPhone) : null,
    });
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + (error ? '&e=' + encodeURIComponent(error) : '&ok=1'));
}
