import 'server-only';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { files, users } from '@/db/schema';
import { finVoucherItems, finVoucherRequests, type VoucherLine } from '@/db/schema-finance';
import { isMissingTable } from './db-ready';
import { createVoucher, finLog } from './finance';
import { UserError } from './users';

/**
 * ভাউচারের বাড়তি অংশ: লাইন ও বিলের ছবি (fin_voucher_items), আর খরচের আবেদন ও অনুমোদন (fin_voucher_requests)।
 * টেবিল না থাকলে (neon-update-8.sql চালানো বাকি) পড়ার কাজগুলো ফাঁকা ফেরত দেয় — আগের পাতা ভাঙে না।
 */

/** ফর্মে আসা ছবির আইডি — এই প্রতিষ্ঠানেরই ছবি কি না */
export async function ownImage(institutionId: string, fileId: string | null | undefined) {
  if (!fileId || !/^[0-9a-f-]{36}$/i.test(fileId)) return null;
  const [f] = await db.select({ id: files.id }).from(files).where(and(eq(files.id, fileId), eq(files.institutionId, institutionId), eq(files.kind, 'image')));
  return f?.id ?? null;
}

export type Items = { lines: VoucherLine[]; fileUrl: string | null; fileId: string | null };
export async function voucherItems(ids: string[]): Promise<Map<string, Items>> {
  if (!ids.length) return new Map();
  try {
    const rows = await db.select({ i: finVoucherItems, url: files.url }).from(finVoucherItems).leftJoin(files, eq(files.id, finVoucherItems.fileId))
      .where(inArray(finVoucherItems.ledgerEntryId, ids));
    return new Map(rows.map(({ i, url }) => [i.ledgerEntryId, { lines: i.lines, fileUrl: url, fileId: i.fileId }]));
  } catch (e) { if (isMissingTable(e)) return new Map(); throw e; }
}

/* ======================= খরচের আবেদন ======================= */
type ReqInput = { type: 'income' | 'expense'; category: string; amount: number; method: string; date: string; payee: string | null; note: string | null; lines: VoucherLine[]; fileId: string | null };

export async function createRequest(institutionId: string, userId: string, x: ReqInput) {
  const [r] = await db.insert(finVoucherRequests).values({ institutionId, requestedBy: userId, ...x }).returning();
  await finLog({ institutionId, userId, action: 'voucher-request', detail: { category: x.category, amount: x.amount, type: x.type } });
  return r;
}

export async function listRequests(institutionId: string, status?: 'pending') {
  try {
    return await db.select({ r: finVoucherRequests, who: users.name, url: files.url }).from(finVoucherRequests)
      .leftJoin(users, eq(users.id, finVoucherRequests.requestedBy)).leftJoin(files, eq(files.id, finVoucherRequests.fileId))
      .where(and(eq(finVoucherRequests.institutionId, institutionId), status ? eq(finVoucherRequests.status, status) : undefined))
      .orderBy(desc(finVoucherRequests.createdAt)).limit(100);
  } catch (e) { if (isMissingTable(e)) return []; throw e; }
}

/** অনুমোদন: তখনই আসল ভাউচার (নম্বরসহ) তৈরি হয় — লিখেছেন আবেদনকারী, অনুমোদন অডিটে */
export async function approveRequest(institutionId: string, userId: string, id: string) {
  const [r] = await db.select().from(finVoucherRequests).where(and(eq(finVoucherRequests.id, id), eq(finVoucherRequests.institutionId, institutionId)));
  if (!r) throw new UserError('আবেদন পাওয়া যায়নি');
  if (r.status !== 'pending') throw new UserError('এই আবেদনের সিদ্ধান্ত আগেই হয়েছে');
  // আগে "অনুমোদিত" করি (শর্তসহ) — দুজন একসাথে চাপলেও ভাউচার একবারই হয়
  const claimed = await db.update(finVoucherRequests).set({ status: 'approved', decidedBy: userId, decidedAt: new Date() })
    .where(and(eq(finVoucherRequests.id, id), eq(finVoucherRequests.status, 'pending'))).returning({ id: finVoucherRequests.id });
  if (!claimed.length) throw new UserError('এই আবেদনের সিদ্ধান্ত আগেই হয়েছে');
  try {
    const v = await createVoucher({
      institutionId, userId: r.requestedBy ?? userId, type: r.type, category: r.category, amount: r.amount, date: r.date, method: r.method,
      payee: r.payee, note: r.note, lines: r.lines, fileId: r.fileId,
    });
    await db.update(finVoucherRequests).set({ ledgerEntryId: v.entry.id }).where(eq(finVoucherRequests.id, id));
    await finLog({ institutionId, userId, action: 'voucher-approve', detail: { voucherNo: v.voucherNo, category: r.category, amount: r.amount } });
    return v.voucherNo;
  } catch (e) {
    await db.update(finVoucherRequests).set({ status: 'pending', decidedBy: null, decidedAt: null }).where(eq(finVoucherRequests.id, id));
    throw e;
  }
}

export async function rejectRequest(institutionId: string, userId: string, id: string, reason: string) {
  const r = await db.update(finVoucherRequests).set({ status: 'rejected', decidedBy: userId, decidedAt: new Date(), decisionNote: reason })
    .where(and(eq(finVoucherRequests.id, id), eq(finVoucherRequests.institutionId, institutionId), eq(finVoucherRequests.status, 'pending')))
    .returning({ category: finVoucherRequests.category, amount: finVoucherRequests.amount });
  if (!r.length) throw new UserError('অপেক্ষমাণ আবেদন পাওয়া যায়নি');
  await finLog({ institutionId, userId, action: 'voucher-reject', note: reason, detail: { category: r[0].category, amount: r[0].amount } });
}
