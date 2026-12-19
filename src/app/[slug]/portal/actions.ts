'use server';
import { and, eq, gt, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { invoices, paymentReports } from '@/db/schema';
import { feedback, gatewayPayments } from '@/db/schema-extra';
import { cleanCat, cleanMessage } from '@/lib/feedback';
import { getConfig, pathEnabled } from '@/lib/config';
import { normalizePhone } from '@/lib/format';
import { gatewayCreds, initSession } from '@/lib/gateway';
import { newTranId } from '@/lib/gateway-core';
import { siteOrigin } from '@/lib/origin';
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

/** অনলাইনে পরিশোধ — বাছাই করা বকেয়ার মোট টাকা নিয়ে SSLCommerz-এর পাতায় পাঠায় */
export async function startOnlinePay(slug: string, studentId: string, fd: FormData) {
  const { inst, guardian, kids } = await requireGuardian(slug);
  const back = `${instBase(slug)}/portal?c=${studentId}`;
  let url = '';
  try {
    const kid = kids.find((k) => k.id === studentId);
    if (!kid) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
    const creds = gatewayCreds(inst);
    if (!creds || !pathEnabled(getConfig(inst.site, inst.type), '/online-pay')) throw new UserError('অনলাইন পেমেন্ট এখন চালু নেই');
    const picked = fd.getAll('inv').map(String);
    const dues = await db.select().from(invoices)
      .where(and(eq(invoices.institutionId, inst.id), eq(invoices.studentId, kid.id), gt(sql`${invoices.amount} - ${invoices.paid}`, 0)));
    const chosen = dues.filter((i) => picked.includes(i.id));
    if (!chosen.length) throw new UserError('কোন ফি দেবেন, বাছাই করুন');
    const amount = chosen.reduce((a, i) => a + i.amount - i.paid, 0);
    if (amount < 10) throw new UserError('সর্বনিম্ন ১০ টাকা');
    const tranId = newTranId();
    await db.insert(gatewayPayments).values({ institutionId: inst.id, studentId: kid.id, tranId, amount, invoiceIds: chosen.map((i) => i.id) });
    url = await initSession(creds, {
      tranId, amount, origin: await siteOrigin(), slug,
      name: guardian.name, phone: guardian.phone, product: `${kid.name} — ${chosen.map((i) => i.label).join(', ')}`,
    });
  } catch (e) {
    url = `${back}&e=${encodeURIComponent(errorText(e))}#fees`;
  }
  redirect(url);
}

/** অভিভাবকের মতামত ও অভিযোগ */
export async function submitFeedback(slug: string, fd: FormData) {
  const { inst, guardian, kids } = await requireGuardian(slug);
  const back = `${instBase(slug)}/portal/feedback`;
  let url = back;
  try {
    if (!pathEnabled(getConfig(inst.site, inst.type), '/feedback')) throw new UserError('এই সুবিধা এখন চালু নেই');
    const m = cleanMessage(fd.get('message'));
    if (!m.ok) throw new UserError(m.error);
    const sid = String(fd.get('studentId') ?? '');
    const kid = kids.find((k) => k.id === sid);
    // একই অভিভাবক এক ঘণ্টায় ১০টার বেশি নয়
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(feedback)
      .where(and(eq(feedback.guardianId, guardian.id), sql`${feedback.createdAt} > now() - interval '1 hour'`));
    if (n >= 10) throw new UserError('অল্প সময়ে অনেকগুলো পাঠিয়েছেন — একটু পরে চেষ্টা করুন');
    await db.insert(feedback).values({
      institutionId: inst.id, guardianId: guardian.id, studentId: kid?.id ?? null, source: 'portal',
      category: cleanCat(fd.get('category')), message: m.text, anonymous: fd.get('anonymous') === 'on',
    });
    url = `${back}?ok=1`;
  } catch (e) {
    url = `${back}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(back);
  redirect(url);
}
