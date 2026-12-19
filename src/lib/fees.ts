import 'server-only';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { db, withTx, type TxDb } from '@/db';
import { classes, counters, invoices, paymentLines, payments, students } from '@/db/schema';
import { MONTHS, todayBD } from './format';

/** প্রতিষ্ঠানের ভেতরে ধারাবাহিক নম্বর — একসাথে দুজন আদায় করলেও নম্বর একই হবে না */
export async function nextNumber(tx: TxDb, institutionId: string, key: string) {
  const [r] = await tx
    .insert(counters)
    .values({ institutionId, key, value: 1 })
    .onConflictDoUpdate({ target: [counters.institutionId, counters.key], set: { value: sql`${counters.value} + 1` } })
    .returning({ v: counters.value });
  return r.v;
}

/**
 * টাকা আদায়: বাছাই করা ইনভয়েসগুলোতে পুরোনোটা আগে — এই ক্রমে টাকা বসে।
 * সব কাজ একটা ট্রানজ্যাকশনে: রসিদ, লাইন, ইনভয়েস আপডেট — হয় সব হবে, নয় কিছুই না।
 */
export async function collectPayment(o: {
  institutionId: string; studentId: string; invoiceIds: string[]; amount: number;
  method: string; trxId?: string | null; note?: string | null; userId: string | null;
}) {
  if (!o.invoiceIds.length) throw new Error('কমপক্ষে একটা ইনভয়েস বাছাই করুন');
  if (!(o.amount > 0)) throw new Error('টাকার পরিমাণ সঠিক নয়');
  return withTx(async (tx) => {
    const invs = await tx
      .select()
      .from(invoices)
      .where(and(
        eq(invoices.institutionId, o.institutionId),
        eq(invoices.studentId, o.studentId),
        inArray(invoices.id, o.invoiceIds),
      ))
      .orderBy(invoices.dueDate)
      .for('update');

    let left = Math.round(o.amount);
    const lines: { invoiceId: string; amount: number }[] = [];
    for (const i of invs) {
      const due = i.amount - i.paid;
      if (due <= 0 || left <= 0) continue;
      const x = Math.min(due, left);
      lines.push({ invoiceId: i.id, amount: x });
      left -= x;
    }
    if (!lines.length) throw new Error('বাছাই করা ইনভয়েসে কোনো বকেয়া নেই');

    const year = todayBD().slice(0, 4);
    const n = await nextNumber(tx, o.institutionId, `receipt-${year}`);
    const [p] = await tx.insert(payments).values({
      institutionId: o.institutionId,
      studentId: o.studentId,
      receiptNo: `R-${year}-${String(n).padStart(5, '0')}`,
      amount: lines.reduce((a, l) => a + l.amount, 0),
      method: o.method,
      trxId: o.trxId || null,
      note: o.note || null,
      paidOn: todayBD(),
      receivedBy: o.userId,
    }).returning();
    await tx.insert(paymentLines).values(lines.map((l) => ({ ...l, paymentId: p.id })));
    for (const l of lines) {
      await tx.update(invoices).set({ paid: sql`${invoices.paid} + ${l.amount}` }).where(eq(invoices.id, l.invoiceId));
    }
    return p;
  });
}

/** একজন শিক্ষার্থীর বকেয়া ইনভয়েস, পুরোনোটা আগে */
export function dueInvoices(institutionId: string, studentId: string) {
  return db.select().from(invoices)
    .where(and(eq(invoices.institutionId, institutionId), eq(invoices.studentId, studentId), gt(sql`${invoices.amount} - ${invoices.paid}`, 0)))
    .orderBy(invoices.dueDate);
}

/**
 * একটা মাসের বেতনের ইনভয়েস সব সক্রিয় শিক্ষার্থীর জন্য — দুবার চালালেও ডুপ্লিকেট হয় না (ref unique)।
 * month: 1–12
 */
export async function generateTuition(institutionId: string, year: number, month: number) {
  const ref = `tuition-${year}-${String(month).padStart(2, '0')}`;
  const rows = await db
    .select({ id: students.id, discount: students.discountPct, fee: classes.monthlyFee })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(eq(students.institutionId, institutionId), eq(students.status, 'active')));
  if (!rows.length) return 0;
  const values = rows
    .map((r) => ({
      institutionId,
      studentId: r.id,
      kind: 'tuition' as const,
      ref,
      label: `মাসিক বেতন — ${MONTHS[month - 1]}`,
      amount: Math.round((r.fee * (100 - r.discount)) / 100),
      dueDate: `${year}-${String(month).padStart(2, '0')}-10`,
    }))
    .filter((v) => v.amount > 0);
  if (!values.length) return 0;
  const inserted = await db.insert(invoices).values(values).onConflictDoNothing().returning({ id: invoices.id });
  return inserted.length;
}
