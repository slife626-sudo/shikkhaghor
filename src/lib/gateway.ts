import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { guardians, institutions, students } from '@/db/schema';
import { gatewayPayments } from '@/db/schema-extra';
import { getConfig } from './config';
import { collectPayment, extraNote } from './fees';
import { checkValidation, methodOf, sslHost, SSL_INIT_PATH, SSL_VALIDATE_PATH, type ValidationResp } from './gateway-core';

type Inst = typeof institutions.$inferSelect;

/** দোকানের আইডি ও পাসওয়ার্ড — পাসওয়ার্ড শুধু সার্ভারে পড়া হয়, কখনো ব্রাউজারে যায় না */
export function gatewayCreds(inst: Inst) {
  const g = getConfig(inst.site, inst.type).gateway;
  const secret = inst.site?.gatewaySecret ?? '';
  if (!g.enabled || !g.storeId || !secret) return null;
  return { storeId: g.storeId, secret, sandbox: g.sandbox };
}

/** পেমেন্ট সেশন খুলে গেটওয়ের পাতার লিংক আনে */
export async function initSession(creds: NonNullable<ReturnType<typeof gatewayCreds>>, o: {
  tranId: string; amount: number; origin: string; slug: string;
  name: string; phone: string; email?: string | null; product: string;
}) {
  const cb = (k: string) => `${o.origin}/api/pay/${encodeURIComponent(o.slug)}/${k}`;
  const body = new URLSearchParams({
    store_id: creds.storeId, store_passwd: creds.secret,
    total_amount: String(o.amount), currency: 'BDT', tran_id: o.tranId,
    success_url: cb('success'), fail_url: cb('fail'), cancel_url: cb('cancel'), ipn_url: cb('ipn'),
    cus_name: o.name.slice(0, 50) || 'Guardian', cus_email: o.email || 'noreply@example.com', cus_phone: o.phone || '01700000000',
    cus_add1: 'Bangladesh', cus_city: 'Bangladesh', cus_country: 'Bangladesh',
    shipping_method: 'NO', num_of_item: '1',
    product_name: o.product.slice(0, 100), product_category: 'Education', product_profile: 'non-physical-goods',
  });
  const r = await fetch(`${sslHost(creds.sandbox)}${SSL_INIT_PATH}`, { method: 'POST', body, cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as { status?: string; GatewayPageURL?: string; failedreason?: string };
  if (j.status !== 'SUCCESS' || !j.GatewayPageURL) throw new Error(`গেটওয়ে চালু করা গেল না${j.failedreason ? `: ${j.failedreason}` : ''}`);
  return j.GatewayPageURL;
}

async function validate(creds: NonNullable<ReturnType<typeof gatewayCreds>>, valId: string) {
  const q = new URLSearchParams({ val_id: valId, store_id: creds.storeId, store_passwd: creds.secret, format: 'json', v: '1' });
  const r = await fetch(`${sslHost(creds.sandbox)}${SSL_VALIDATE_PATH}?${q}`, { cache: 'no-store' });
  return (await r.json().catch(() => ({}))) as ValidationResp & Record<string, unknown>;
}

/**
 * success বা IPN — দুটোই এখানে আসে, যেকোনো ক্রমে, একাধিকবারও।
 * সার্ভার থেকে যাচাই করে, তারপর একবারই রসিদ বানায় (status 'pending' → 'paid' দাবি করে যে আগে পায়)।
 */
export async function settle(tranId: string, valId: string) {
  const [row] = await db.select().from(gatewayPayments).where(eq(gatewayPayments.tranId, tranId));
  if (!row) return { ok: false as const, reason: 'লেনদেন পাওয়া যায়নি' };
  const inst = await db.query.institutions.findFirst({ where: eq(institutions.id, row.institutionId) });
  if (!inst) return { ok: false as const, reason: 'প্রতিষ্ঠান পাওয়া যায়নি' };
  if (row.status === 'paid') return { ok: true as const, row };
  const creds = gatewayCreds(inst);
  if (!creds || !valId) return { ok: false as const, reason: 'গেটওয়ে সেটিং নেই' };
  const v = await validate(creds, valId);
  const chk = checkValidation(v, row);
  if (!chk.ok) {
    await db.update(gatewayPayments).set({ note: chk.reason, raw: v, updatedAt: sql`now()` })
      .where(and(eq(gatewayPayments.id, row.id), inArray(gatewayPayments.status, ['pending', 'failed', 'cancelled'])));
    return { ok: false as const, reason: chk.reason };
  }
  // দাবি — দুটো অনুরোধ একসাথে এলে একটাই জেতে
  const claimed = await db.update(gatewayPayments).set({ status: 'paid', valId, raw: v, updatedAt: sql`now()` })
    .where(and(eq(gatewayPayments.id, row.id), inArray(gatewayPayments.status, ['pending', 'failed', 'cancelled']))).returning();
  if (!claimed.length) return { ok: true as const, row };
  // রসিদ: অভিভাবকের অ্যাকাউন্টকে "গ্রহীতা" ধরা হয়
  const [g] = await db.select({ uid: guardians.userId }).from(students).innerJoin(guardians, eq(guardians.id, students.guardianId)).where(eq(students.id, row.studentId));
  try {
    const p = await collectPayment({
      institutionId: row.institutionId, studentId: row.studentId, invoiceIds: row.invoiceIds, amount: row.amount,
      method: methodOf(v.card_type), trxId: v.bank_tran_id || tranId, note: `অনলাইন পেমেন্ট ${tranId}`, userId: g?.uid ?? null, extra: 'spread',
    });
    await db.update(gatewayPayments).set({ paymentId: p.id, note: p.extra > 0 ? extraNote(p.extra) : null, updatedAt: sql`now()` }).where(eq(gatewayPayments.id, row.id));
  } catch (e) {
    // টাকা এসেছে কিন্তু রসিদ হয়নি (যেমন ইতিমধ্যে হাতে আদায় হয়ে গেছে) — হিসাবরক্ষক দেখবেন
    await db.update(gatewayPayments).set({ note: `টাকা এসেছে, রসিদ হয়নি: ${e instanceof Error ? e.message : String(e)}`, updatedAt: sql`now()` }).where(eq(gatewayPayments.id, row.id));
  }
  return { ok: true as const, row };
}

/** fail/cancel — শুধু এখনো 'pending' থাকলে */
export async function markClosed(tranId: string, status: 'failed' | 'cancelled') {
  await db.update(gatewayPayments).set({ status, updatedAt: sql`now()` })
    .where(and(eq(gatewayPayments.tranId, tranId), eq(gatewayPayments.status, 'pending')));
  const [row] = await db.select({ studentId: gatewayPayments.studentId }).from(gatewayPayments).where(eq(gatewayPayments.tranId, tranId));
  return row;
}
