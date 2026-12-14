import 'server-only';
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { donations, ledgerEntries, payments, students, users } from '@/db/schema';
import { finAccounts, finBillPayments, finBills, finParties, finTransfers, finVouchers } from '@/db/schema-finance';
import { orEmpty } from './db-ready';
import { filterTx, type Tx, type TxFilter } from './transactions-engine';

/**
 * "সব লেনদেন" — ফি আদায়, আয়-ব্যয়/ভাউচার, বিলের আদায়, দান আর স্থানান্তর এক তালিকায়।
 * বাতিল করা লেনদেন থাকে না (বাতিল তালিকা আলাদা)। প্রতিটি ধরনের সর্বোচ্চ ৩০০০টি — বড় সময়ের জন্য তারিখ ছোট করুন।
 */
const MAX = 3000;

export async function allTransactions(institutionId: string, f: TxFilter, base: string): Promise<Tx[]> {
  const fin = `${base}/finance`;
  const [pays, leds, dons, trs, accs] = await Promise.all([
    db.select({ p: payments, name: students.name, by: users.name }).from(payments)
      .innerJoin(students, eq(students.id, payments.studentId)).leftJoin(users, eq(users.id, payments.receivedBy))
      .where(and(eq(payments.institutionId, institutionId), gte(payments.paidOn, f.from), lte(payments.paidOn, f.to), sql`${payments.amount} > 0`)).limit(MAX),
    db.select({ e: ledgerEntries, v: finVouchers.voucherNo, payee: finVouchers.payee, by: users.name }).from(ledgerEntries)
      .leftJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id)).leftJoin(users, eq(users.id, ledgerEntries.createdBy))
      .where(and(eq(ledgerEntries.institutionId, institutionId), gte(ledgerEntries.entryDate, f.from), lte(ledgerEntries.entryDate, f.to))).limit(MAX),
    db.select({ d: donations, by: users.name }).from(donations).leftJoin(users, eq(users.id, donations.receivedBy))
      .where(and(eq(donations.institutionId, institutionId), gte(donations.receivedOn, f.from), lte(donations.receivedOn, f.to))).limit(MAX),
    orEmpty(db.select({ t: finTransfers, by: users.name }).from(finTransfers).leftJoin(users, eq(users.id, finTransfers.createdBy))
      .where(and(eq(finTransfers.institutionId, institutionId), gte(finTransfers.date, f.from), lte(finTransfers.date, f.to))).limit(MAX)),
    orEmpty(db.select().from(finAccounts).where(eq(finAccounts.institutionId, institutionId))),
  ]);
  // বিলের আদায় থেকে আসা আয় — আলাদা করে চিনে নিই (রসিদ নম্বর ও যাঁর বিল)
  const ids = leds.map((l) => l.e.id);
  const billOf = new Map<string, { receiptNo: string; payId: string; billNo: string; party: string }>();
  if (ids.length) {
    const bp = await orEmpty(db.select({ x: finBillPayments, billNo: finBills.billNo, party: finParties.name }).from(finBillPayments)
      .innerJoin(finBills, eq(finBills.id, finBillPayments.billId)).innerJoin(finParties, eq(finParties.id, finBills.partyId))
      .where(inArray(finBillPayments.ledgerEntryId, ids)));
    for (const r of bp) if (r.x.ledgerEntryId) billOf.set(r.x.ledgerEntryId, { receiptNo: r.x.receiptNo, payId: r.x.id, billNo: r.billNo, party: r.party });
  }
  const an = new Map(accs.map((a) => [a.id, a.name]));

  const rows: Tx[] = [
    ...pays.map(({ p, name, by }) => ({
      date: p.paidOn, at: p.createdAt.getTime(), kind: 'fee' as const, title: 'ফি আদায়', party: name, ref: p.receiptNo, category: 'শিক্ষার্থীর ফি',
      method: p.method, inAmt: p.amount, outAmt: 0, by: by ?? '', note: p.note ?? '', href: `${base}/receipts/${p.id}`, edit: `${fin}/edit/payment/${p.id}`,
    })),
    ...leds.map(({ e, v, payee, by }) => {
      const b = billOf.get(e.id);
      if (b) return {
        date: e.entryDate, at: e.createdAt.getTime(), kind: 'bill' as const, title: 'বিলের আদায়', party: b.party, ref: b.receiptNo, category: e.category,
        method: e.method, inAmt: e.amount, outAmt: 0, by: by ?? '', note: `বিল ${b.billNo}`, href: `${fin}/bills/receipt/${b.payId}`, edit: undefined,
      };
      const inc = e.type === 'income';
      return {
        date: e.entryDate, at: e.createdAt.getTime(), kind: inc ? 'income' as const : 'expense' as const, title: inc ? 'আয়' : 'ব্যয়', party: payee ?? '', ref: v ?? '',
        category: e.category, method: e.method, inAmt: inc ? e.amount : 0, outAmt: inc ? 0 : e.amount, by: by ?? '', note: e.note ?? '',
        href: v ? `${fin}/vouchers/${e.id}` : undefined, edit: `${fin}/edit/ledger/${e.id}`,
      };
    }),
    ...dons.map(({ d, by }) => ({
      date: d.receivedOn, at: d.createdAt.getTime(), kind: 'donation' as const, title: 'দান', party: d.donorName, ref: d.receiptNo, category: 'দান',
      method: d.method, inAmt: d.amount, outAmt: 0, by: by ?? '', note: d.note ?? '', href: `${base}/lillah/receipt/${d.id}`, edit: `${fin}/edit/donation/${d.id}`,
    })),
    ...trs.map(({ t, by }) => ({
      date: t.date, at: t.createdAt.getTime(), kind: 'transfer' as const, title: 'স্থানান্তর', party: `${an.get(t.fromAccountId) ?? '?'} → ${an.get(t.toAccountId) ?? '?'}`,
      ref: '', category: 'স্থানান্তর', method: '', inAmt: 0, outAmt: 0, moved: t.amount, by: by ?? '', note: t.note ?? '', href: undefined, edit: `${fin}/edit/transfer/${t.id}`,
    })),
  ];
  return filterTx(rows, f);
}
