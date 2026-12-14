import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, withTx } from '@/db';
import { ledgerEntries, users } from '@/db/schema';
import { finBillPayments, finBills, finParties, type BillStatus, type VoucherLine } from '@/db/schema-finance';
import { nextNumber } from './fees';
import { finLog } from './finance';
import { linesTotal } from './fin-lines';
import { normalizePhone, todayBD } from './format';
import { UserError } from './users';

/**
 * শিক্ষার্থী ছাড়া অন্যদের বিল (হল/দোকান ভাড়া, বই বিক্রি…)।
 * বিল = পাওনা; আদায় হলে একটা রসিদ (BR-…) আর আয়-ব্যয়ে একটা আয় — তাই ক্যাশ বুক, রিপোর্ট আর "সব লেনদেন"-এ নিজে থেকে পড়ে।
 * রসিদ বাতিল করলে সেই আয় সরে যায়, বিলের টাকা আবার বকেয়া হয়; রসিদটা কারণসহ থেকে যায়।
 */
type Who = { institutionId: string; userId: string };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function parties(institutionId: string) {
  return db.select().from(finParties).where(eq(finParties.institutionId, institutionId)).orderBy(finParties.name).limit(500);
}

export async function listBills(institutionId: string, status?: BillStatus) {
  return db.select({ b: finBills, party: finParties.name, phone: finParties.phone }).from(finBills)
    .innerJoin(finParties, eq(finParties.id, finBills.partyId))
    .where(and(eq(finBills.institutionId, institutionId), status ? eq(finBills.status, status) : undefined))
    .orderBy(desc(finBills.date), desc(finBills.createdAt)).limit(300);
}

export async function loadBill(institutionId: string, id: string) {
  const [row] = await db.select({ b: finBills, p: finParties, who: users.name }).from(finBills)
    .innerJoin(finParties, eq(finParties.id, finBills.partyId)).leftJoin(users, eq(users.id, finBills.createdBy))
    .where(and(eq(finBills.id, id), eq(finBills.institutionId, institutionId)));
  if (!row) return null;
  const pays = await db.select({ x: finBillPayments, who: users.name }).from(finBillPayments).leftJoin(users, eq(users.id, finBillPayments.receivedBy))
    .where(eq(finBillPayments.billId, id)).orderBy(finBillPayments.createdAt);
  return { ...row, pays };
}

export async function loadBillPayment(institutionId: string, id: string) {
  const [row] = await db.select({ x: finBillPayments, b: finBills, p: finParties, who: users.name }).from(finBillPayments)
    .innerJoin(finBills, eq(finBills.id, finBillPayments.billId)).innerJoin(finParties, eq(finParties.id, finBills.partyId))
    .leftJoin(users, eq(users.id, finBillPayments.receivedBy))
    .where(and(eq(finBillPayments.id, id), eq(finBillPayments.institutionId, institutionId)));
  return row ?? null;
}

export async function createBill(w: Who, x: {
  partyId: string | null; partyName: string; phone: string; address: string; category: string; date: string; dueDate: string | null; lines: VoucherLine[]; note: string | null;
}) {
  if (!x.lines.length) throw new UserError('অন্তত একটি লাইন দিন');
  if (x.category.length < 2) throw new UserError('আয়ের খাত লিখুন');
  if (!isDate(x.date)) throw new UserError('তারিখ সঠিক নয়');
  if (x.dueDate && (!isDate(x.dueDate) || x.dueDate < x.date)) throw new UserError('শেষ তারিখ বিলের তারিখের আগে হতে পারে না');
  const amount = linesTotal(x.lines);
  return withTx(async (tx) => {
    let partyId = x.partyId;
    if (partyId) {
      const [p] = await tx.select({ id: finParties.id }).from(finParties).where(and(eq(finParties.id, partyId), eq(finParties.institutionId, w.institutionId)));
      if (!p) throw new UserError('যাঁর নামে বিল, তাঁকে পাওয়া যায়নি');
    } else {
      if (x.partyName.length < 2) throw new UserError('যাঁর নামে বিল, তাঁর নাম লিখুন');
      const phone = x.phone ? normalizePhone(x.phone) : '';
      partyId = (await tx.insert(finParties).values({ institutionId: w.institutionId, name: x.partyName, phone: phone || null, address: x.address || null }).returning())[0].id;
    }
    const y = x.date.slice(0, 4);
    const n = await nextNumber(tx, w.institutionId, `bill-${y}`);
    const billNo = `B-${y}-${String(n).padStart(5, '0')}`;
    const [b] = await tx.insert(finBills).values({
      institutionId: w.institutionId, partyId, billNo, category: x.category, date: x.date, dueDate: x.dueDate, lines: x.lines, amount, note: x.note, createdBy: w.userId,
    }).returning();
    await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'bill', detail: { billNo, amount, category: x.category } });
    return b;
  });
}

export async function payBill(w: Who, billId: string, x: { amount: number; method: string; trxId: string | null; paidOn: string; note: string | null }) {
  if (!Number.isInteger(x.amount) || x.amount < 1) throw new UserError('টাকা সঠিক নয়');
  if (!isDate(x.paidOn) || x.paidOn > todayBD()) throw new UserError('তারিখ সঠিক নয়');
  return withTx(async (tx) => {
    const [b] = await tx.select().from(finBills).where(and(eq(finBills.id, billId), eq(finBills.institutionId, w.institutionId))).for('update');
    if (!b) throw new UserError('বিল পাওয়া যায়নি');
    if (b.status === 'cancelled') throw new UserError('বাতিল বিলে টাকা নেওয়া যায় না');
    const due = b.amount - b.paid;
    if (due <= 0) throw new UserError('এই বিলের সব টাকা আদায় হয়ে গেছে');
    if (x.amount > due) throw new UserError(`বকেয়া ৳${due} — এর বেশি নেওয়া যাবে না`);
    const [party] = await tx.select({ name: finParties.name }).from(finParties).where(eq(finParties.id, b.partyId));
    const y = x.paidOn.slice(0, 4);
    const n = await nextNumber(tx, w.institutionId, `bill-receipt-${y}`);
    const receiptNo = `BR-${y}-${String(n).padStart(5, '0')}`;
    const [e] = await tx.insert(ledgerEntries).values({
      institutionId: w.institutionId, type: 'income', category: b.category, amount: x.amount, method: x.method, entryDate: x.paidOn,
      note: `বিল ${b.billNo} — ${party?.name ?? ''} (${receiptNo})`, createdBy: w.userId,
    }).returning();
    const [pay] = await tx.insert(finBillPayments).values({
      institutionId: w.institutionId, billId, receiptNo, amount: x.amount, method: x.method, trxId: x.trxId, paidOn: x.paidOn, note: x.note,
      ledgerEntryId: e.id, receivedBy: w.userId,
    }).returning();
    const paid = b.paid + x.amount;
    await tx.update(finBills).set({ paid, status: paid >= b.amount ? 'paid' : 'open' }).where(eq(finBills.id, billId));
    await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'bill-pay', detail: { billNo: b.billNo, receiptNo, amount: x.amount } });
    return pay;
  });
}

export async function voidBillPayment(w: Who, payId: string, reason: string) {
  return withTx(async (tx) => {
    const [p] = await tx.select().from(finBillPayments).where(and(eq(finBillPayments.id, payId), eq(finBillPayments.institutionId, w.institutionId))).for('update');
    if (!p) throw new UserError('রসিদ পাওয়া যায়নি');
    if (p.voidedAt) throw new UserError('এই রসিদ আগেই বাতিল হয়েছে');
    const [b] = await tx.select().from(finBills).where(eq(finBills.id, p.billId)).for('update');
    if (p.ledgerEntryId) await tx.delete(ledgerEntries).where(and(eq(ledgerEntries.id, p.ledgerEntryId), eq(ledgerEntries.institutionId, w.institutionId)));
    await tx.update(finBillPayments).set({ voidedAt: new Date(), voidReason: reason, ledgerEntryId: null }).where(eq(finBillPayments.id, payId));
    await tx.update(finBills).set({ paid: sql`greatest(${finBills.paid} - ${p.amount}, 0)`, status: b.status === 'cancelled' ? 'cancelled' : 'open' }).where(eq(finBills.id, p.billId));
    await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'bill-void', note: reason, detail: { billNo: b.billNo, receiptNo: p.receiptNo, amount: p.amount } });
    return { receiptNo: p.receiptNo, billId: p.billId };
  });
}

export async function cancelBill(w: Who, billId: string, reason: string) {
  const [b] = await db.select().from(finBills).where(and(eq(finBills.id, billId), eq(finBills.institutionId, w.institutionId)));
  if (!b) throw new UserError('বিল পাওয়া যায়নি');
  if (b.status === 'cancelled') throw new UserError('বিল আগেই বাতিল');
  if (b.paid > 0) throw new UserError('এই বিলে টাকা আদায় হয়েছে — আগে সেই রসিদগুলো বাতিল করুন');
  await db.update(finBills).set({ status: 'cancelled', cancelReason: reason }).where(eq(finBills.id, billId));
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'bill-cancel', note: reason, detail: { billNo: b.billNo, amount: b.amount } });
}
