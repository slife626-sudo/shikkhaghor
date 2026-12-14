import 'server-only';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, withTx } from '@/db';
import { donations, donors, files, invoices, ledgerEntries, paymentLines, payments, users } from '@/db/schema';
import { finAccounts, finAudit, finBillPayments, finSalaries, finTransfers, finTrash, finVoids, finVoucherItems, finVouchers, type TrashKind, type VoucherLine } from '@/db/schema-finance';
import { orEmpty } from './db-ready';
import { linesTotal, needsLines } from './fin-lines';
import { voucherItems } from './voucher-extra';
import { changeText, diff, unvoidProblems } from './fin-edit-engine';
import { finLog } from './finance';
import { todayBD } from './format';
import { UserError } from './users';

/**
 * টাকার লেনদেন সম্পাদনা, বাতিল ও ফেরত।
 * - সম্পাদনা: আগের ও নতুন মান অডিট লগে ("কী থেকে কী")।
 * - বাতিল: আয়-ব্যয়/ভাউচার, স্থানান্তর ও দান fin_trash-এ পুরোটা রেখে মূল টেবিল থেকে সরে — রিপোর্ট ও ক্যাশ বুক নিজে থেকে বাদ দেয়।
 * - ফেরত: একই id, একই রসিদ/ভাউচার নম্বরে মূল টেবিলে ফিরে আসে।
 * - ফি-র রসিদ: বাতিল আগের মতো (fin_voids), এখন ফেরতও আনা যায়।
 * কে পারবেন তা ঠিক হয় অ্যাকশনে (lib/perms-server)।
 */
type Who = { institutionId: string; userId: string };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
function checkDate(d: string) {
  if (!isDate(d)) throw new UserError('তারিখ সঠিক নয়');
  if (d > todayBD()) throw new UserError('ভবিষ্যতের তারিখ দেওয়া যাবে না');
}
function checkAmount(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 100_000_000) throw new UserError('টাকা সঠিক নয়');
}
const L_LEDGER = { category: 'খাত', amount: 'টাকা', method: 'মাধ্যম', entryDate: 'তারিখ', note: 'বিবরণ', payee: 'প্রাপক/প্রদানকারী', type: 'ধরন' } as const;
const L_TRANSFER = { amount: 'টাকা', date: 'তারিখ', note: 'নোট', from: 'থেকে', to: 'যেখানে' } as const;
const L_DONATION = { donorName: 'দাতা', fund: 'তহবিল', amount: 'টাকা', method: 'মাধ্যম', trxId: 'TrxID', receivedOn: 'তারিখ', note: 'নোট' } as const;
const L_PAYMENT = { paidOn: 'তারিখ', method: 'মাধ্যম', trxId: 'TrxID', note: 'নোট' } as const;

/* ======================= আয়-ব্যয় ও ভাউচার ======================= */
export async function loadLedger(institutionId: string, id: string) {
  const [row] = await db.select({ e: ledgerEntries, v: finVouchers }).from(ledgerEntries)
    .leftJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
    .where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.institutionId, institutionId)));
  if (!row) return null;
  const [sal] = await db.select({ id: finSalaries.id }).from(finSalaries).where(eq(finSalaries.ledgerEntryId, id));
  // বিলের আদায় থেকে আসা আয় — বিলের পাতা থেকেই বাতিল করতে হয় (নইলে বিলের বকেয়া মিলবে না)
  const bill = await orEmpty(db.select({ id: finBillPayments.billId }).from(finBillPayments).where(eq(finBillPayments.ledgerEntryId, id)));
  const items = (await voucherItems([id])).get(id) ?? null;
  return { ...row, salary: Boolean(sal), billId: bill[0]?.id ?? null, items };
}
const SALARY_MSG = 'এটা বেতন-ভাতার ভাউচার — বদলাতে বা বাতিল করতে হিসাব কেন্দ্র → বেতন-ভাতা থেকে "পরিশোধ বাতিল" করুন';
const BILL_MSG = 'এটা বিলের টাকা আদায়ের আয় — বদলাতে বা বাতিল করতে হিসাব কেন্দ্র → বিল থেকে সেই রসিদ বাতিল করুন';

export async function editLedger(w: Who, id: string, x: { type: 'income' | 'expense'; category: string; amount: number; method: string; entryDate: string; note: string | null; payee: string | null }, lines?: VoucherLine[]) {
  const cur = await loadLedger(w.institutionId, id);
  if (!cur) throw new UserError('লেনদেন পাওয়া যায়নি');
  if (cur.salary) throw new UserError(SALARY_MSG);
  if (cur.billId) throw new UserError(BILL_MSG);
  // লাইন দেওয়া থাকলে মোট টাকা = লাইনের যোগফল
  if (lines && lines.length) x = { ...x, amount: linesTotal(lines) };
  const oldLines = cur.items?.lines ?? [];
  const newLines = lines ? (needsLines(lines) ? lines : []) : oldLines;
  const linesChanged = JSON.stringify(oldLines) !== JSON.stringify(newLines);
  if (x.category.length < 2) throw new UserError('খাত লিখুন');
  checkAmount(x.amount); checkDate(x.entryDate);
  // ভাউচার নম্বরে ধরন লেখা (DV/CV) — নম্বরযুক্ত ভাউচারের ধরন বদলানো যায় না
  if (cur.v && x.type !== cur.e.type) throw new UserError('নম্বরযুক্ত ভাউচারের ধরন (আয়/ব্যয়) বদলানো যায় না — বাতিল করে নতুন ভাউচার করুন');
  const ch = diff({ ...cur.e, payee: cur.v?.payee ?? null }, { ...x, payee: cur.v ? x.payee : null }, L_LEDGER);
  if (linesChanged) ch.push({ field: 'লাইন', from: oldLines.map((l) => `${l.label} ৳${l.amount}`).join(', ') || null, to: newLines.map((l) => `${l.label} ৳${l.amount}`).join(', ') || null });
  if (!ch.length) return { changed: 0, ref: cur.v?.voucherNo ?? cur.e.category };
  await withTx(async (tx) => {
    await tx.update(ledgerEntries).set({ type: x.type, category: x.category, amount: x.amount, method: x.method, entryDate: x.entryDate, note: x.note })
      .where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.institutionId, w.institutionId)));
    if (cur.v) await tx.update(finVouchers).set({ payee: x.payee }).where(eq(finVouchers.ledgerEntryId, id));
    if (linesChanged) {
      if (cur.items) await tx.update(finVoucherItems).set({ lines: newLines }).where(eq(finVoucherItems.ledgerEntryId, id));
      else await tx.insert(finVoucherItems).values({ ledgerEntryId: id, institutionId: w.institutionId, lines: newLines });
    }
  });
  const ref = cur.v?.voucherNo ?? cur.e.category;
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'edit-ledger', note: changeText(ch), detail: { ref, id, changes: ch } });
  return { changed: ch.length, ref };
}

export async function trashLedger(w: Who, id: string, reason: string) {
  const cur = await loadLedger(w.institutionId, id);
  if (!cur) throw new UserError('লেনদেন পাওয়া যায়নি');
  if (cur.salary) throw new UserError(SALARY_MSG);
  if (cur.billId) throw new UserError(BILL_MSG);
  const label = `${cur.v ? cur.v.voucherNo + ' · ' : ''}${cur.e.type === 'income' ? 'আয়' : 'ব্যয়'} · ${cur.e.category}`;
  await withTx(async (tx) => {
    await tx.insert(finTrash).values({
      institutionId: w.institutionId, kind: 'ledger', recordId: id, label, amount: cur.e.amount, recordDate: cur.e.entryDate,
      data: { entry: cur.e, voucher: cur.v, items: cur.items ? { lines: cur.items.lines, fileId: cur.items.fileId } : null }, reason, deletedBy: w.userId,
    });
    await tx.delete(ledgerEntries).where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.institutionId, w.institutionId))); // ভাউচার সাথে সরে
  });
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'trash', note: reason, detail: { kind: 'ledger', label, amount: cur.e.amount } });
  return label;
}

/* ======================= স্থানান্তর ======================= */
export async function loadTransfer(institutionId: string, id: string) {
  const [t] = await db.select().from(finTransfers).where(and(eq(finTransfers.id, id), eq(finTransfers.institutionId, institutionId)));
  return t ?? null;
}

export async function editTransfer(w: Who, id: string, x: { from: string; to: string; amount: number; date: string; note: string | null }) {
  const cur = await loadTransfer(w.institutionId, id);
  if (!cur) throw new UserError('স্থানান্তর পাওয়া যায়নি');
  if (!x.from || !x.to || x.from === x.to) throw new UserError('দুটো আলাদা হিসাব বাছুন');
  checkAmount(x.amount); checkDate(x.date);
  const accs = await db.select().from(finAccounts).where(eq(finAccounts.institutionId, w.institutionId));
  const name = new Map(accs.map((a) => [a.id, a.name]));
  if (!name.has(x.from) || !name.has(x.to)) throw new UserError('হিসাব পাওয়া যায়নি');
  const ch = diff(
    { from: name.get(cur.fromAccountId) ?? '', to: name.get(cur.toAccountId) ?? '', amount: cur.amount, date: cur.date, note: cur.note },
    { from: name.get(x.from), to: name.get(x.to), amount: x.amount, date: x.date, note: x.note }, L_TRANSFER);
  if (!ch.length) return 0;
  await db.update(finTransfers).set({ fromAccountId: x.from, toAccountId: x.to, amount: x.amount, date: x.date, note: x.note })
    .where(and(eq(finTransfers.id, id), eq(finTransfers.institutionId, w.institutionId)));
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'edit-transfer', note: changeText(ch), detail: { ref: `${name.get(x.from)} → ${name.get(x.to)}`, id, changes: ch } });
  return ch.length;
}

export async function trashTransfer(w: Who, id: string, reason: string) {
  const cur = await loadTransfer(w.institutionId, id);
  if (!cur) throw new UserError('স্থানান্তর পাওয়া যায়নি');
  const accs = await db.select().from(finAccounts).where(eq(finAccounts.institutionId, w.institutionId));
  const name = new Map(accs.map((a) => [a.id, a.name]));
  const label = `স্থানান্তর · ${name.get(cur.fromAccountId) ?? '?'} → ${name.get(cur.toAccountId) ?? '?'}`;
  await withTx(async (tx) => {
    await tx.insert(finTrash).values({ institutionId: w.institutionId, kind: 'transfer', recordId: id, label, amount: cur.amount, recordDate: cur.date, data: { transfer: cur }, reason, deletedBy: w.userId });
    await tx.delete(finTransfers).where(and(eq(finTransfers.id, id), eq(finTransfers.institutionId, w.institutionId)));
  });
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'trash', note: reason, detail: { kind: 'transfer', label, amount: cur.amount } });
  return label;
}

/* ======================= দান ======================= */
export async function loadDonation(institutionId: string, id: string) {
  const [d] = await db.select().from(donations).where(and(eq(donations.id, id), eq(donations.institutionId, institutionId)));
  return d ?? null;
}
type Fund = (typeof donations.$inferSelect)['fund'];

export async function editDonation(w: Who, id: string, x: { donorName: string; fund: Fund; amount: number; method: string; trxId: string | null; receivedOn: string; note: string | null }) {
  const cur = await loadDonation(w.institutionId, id);
  if (!cur) throw new UserError('দান পাওয়া যায়নি');
  if (x.donorName.length < 2) throw new UserError('দাতার নাম দিন');
  checkAmount(x.amount); checkDate(x.receivedOn);
  const ch = diff(cur, x, L_DONATION);
  if (!ch.length) return 0;
  await db.update(donations).set(x).where(and(eq(donations.id, id), eq(donations.institutionId, w.institutionId)));
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'edit-donation', note: changeText(ch), detail: { ref: cur.receiptNo, id, changes: ch } });
  return ch.length;
}

export async function trashDonation(w: Who, id: string, reason: string) {
  const cur = await loadDonation(w.institutionId, id);
  if (!cur) throw new UserError('দান পাওয়া যায়নি');
  const label = `${cur.receiptNo} · দান — ${cur.donorName}`;
  await withTx(async (tx) => {
    await tx.insert(finTrash).values({ institutionId: w.institutionId, kind: 'donation', recordId: id, label, amount: cur.amount, recordDate: cur.receivedOn, data: { donation: cur }, reason, deletedBy: w.userId });
    await tx.delete(donations).where(and(eq(donations.id, id), eq(donations.institutionId, w.institutionId)));
  });
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'trash', note: reason, detail: { kind: 'donation', label, amount: cur.amount } });
  return label;
}

/* ======================= বাতিল থেকে ফেরত ======================= */
const toDate = (v: unknown) => (v ? new Date(String(v)) : new Date());

export async function restoreTrash(w: Who, trashId: string) {
  const [t] = await db.select().from(finTrash).where(and(eq(finTrash.id, trashId), eq(finTrash.institutionId, w.institutionId)));
  if (!t) throw new UserError('বাতিল তালিকায় পাওয়া যায়নি');
  const d = t.data as Record<string, Record<string, unknown> | null>;
  // যিনি লিখেছিলেন বা যে ফাইল যুক্ত ছিল, সেটা এর মধ্যে মুছে গেলে খালি রাখা হয় (নইলে ফেরত আনা আটকে যেত)
  const userOk = async (u: unknown) => (typeof u === 'string' && (await db.select({ id: users.id }).from(users).where(eq(users.id, u))).length ? u : null);

  await withTx(async (tx) => {
    if (t.kind === 'ledger') {
      const e = d.entry!; const v = d.voucher;
      const fileId = typeof e.voucherFileId === 'string' && (await tx.select({ id: files.id }).from(files).where(eq(files.id, e.voucherFileId))).length ? e.voucherFileId : null;
      if (v && (await tx.select({ n: finVouchers.voucherNo }).from(finVouchers).where(and(eq(finVouchers.institutionId, w.institutionId), eq(finVouchers.voucherNo, String(v.voucherNo))))).length) {
        throw new UserError(`ভাউচার নম্বর ${v.voucherNo} এখন অন্য ভাউচারে আছে — ফেরত আনা গেল না`);
      }
      await tx.insert(ledgerEntries).values({
        id: t.recordId, institutionId: w.institutionId, type: e.type as 'income' | 'expense', category: String(e.category), amount: Number(e.amount),
        method: String(e.method), entryDate: String(e.entryDate), note: (e.note as string | null) ?? null, voucherFileId: fileId,
        createdBy: await userOk(e.createdBy), createdAt: toDate(e.createdAt),
      });
      if (v) await tx.insert(finVouchers).values({
        ledgerEntryId: t.recordId, institutionId: w.institutionId, voucherNo: String(v.voucherNo), payee: (v.payee as string | null) ?? null,
        createdBy: await userOk(v.createdBy), createdAt: toDate(v.createdAt),
      });
      const it = d.items;
      if (it) {
        const fid = typeof it.fileId === 'string' && (await tx.select({ id: files.id }).from(files).where(eq(files.id, it.fileId))).length ? it.fileId : null;
        await tx.insert(finVoucherItems).values({ ledgerEntryId: t.recordId, institutionId: w.institutionId, lines: (it.lines as VoucherLine[]) ?? [], fileId: fid });
      }
    } else if (t.kind === 'transfer') {
      const x = d.transfer!;
      const ids = [String(x.fromAccountId), String(x.toAccountId)];
      const have = await tx.select({ id: finAccounts.id }).from(finAccounts).where(and(eq(finAccounts.institutionId, w.institutionId), inArray(finAccounts.id, ids)));
      if (have.length < 2) throw new UserError('যে হিসাবের মধ্যে স্থানান্তর ছিল, সেটা আর নেই — ফেরত আনা গেল না');
      await tx.insert(finTransfers).values({
        id: t.recordId, institutionId: w.institutionId, fromAccountId: ids[0], toAccountId: ids[1], amount: Number(x.amount), date: String(x.date),
        note: (x.note as string | null) ?? null, createdBy: await userOk(x.createdBy), createdAt: toDate(x.createdAt),
      });
    } else {
      const x = d.donation!;
      if ((await tx.select({ id: donations.id }).from(donations).where(and(eq(donations.institutionId, w.institutionId), eq(donations.receiptNo, String(x.receiptNo))))).length) {
        throw new UserError(`রসিদ নম্বর ${x.receiptNo} এখন অন্য দানে আছে — ফেরত আনা গেল না`);
      }
      const donorId = typeof x.donorId === 'string' && (await tx.select({ id: donors.id }).from(donors).where(eq(donors.id, x.donorId))).length ? x.donorId : null;
      await tx.insert(donations).values({
        id: t.recordId, institutionId: w.institutionId, donorId, donorName: String(x.donorName), fund: x.fund as Fund, amount: Number(x.amount),
        method: String(x.method), trxId: (x.trxId as string | null) ?? null, receivedOn: String(x.receivedOn), receiptNo: String(x.receiptNo),
        note: (x.note as string | null) ?? null, receivedBy: await userOk(x.receivedBy), createdAt: toDate(x.createdAt),
      });
    }
    await tx.delete(finTrash).where(eq(finTrash.id, t.id));
  });
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'restore', note: t.reason, detail: { kind: t.kind, label: t.label, amount: t.amount } });
  return t.label;
}

export async function trashList(institutionId: string) {
  return db.select({ t: finTrash, who: users.name }).from(finTrash).leftJoin(users, eq(users.id, finTrash.deletedBy))
    .where(eq(finTrash.institutionId, institutionId)).orderBy(desc(finTrash.createdAt)).limit(300);
}
export const TRASH_KIND: Record<TrashKind, string> = { ledger: 'আয়-ব্যয় / ভাউচার', transfer: 'স্থানান্তর', donation: 'দান' };

/* ======================= ফি-র রসিদ ======================= */
export async function loadPayment(institutionId: string, id: string) {
  const [p] = await db.select().from(payments).where(and(eq(payments.id, id), eq(payments.institutionId, institutionId)));
  if (!p) return null;
  const [v] = await db.select().from(finVoids).where(eq(finVoids.paymentId, id));
  return { p, voided: v ?? null };
}

/** রসিদের তারিখ, মাধ্যম, TrxID ও নোট — টাকা বদলাতে হলে রসিদ বাতিল করে নতুন আদায় নিতে হয় (কোন বিলে কত গেছে তা ঠিক থাকে) */
export async function editPayment(w: Who, id: string, x: { paidOn: string; method: string; trxId: string | null; note: string | null }) {
  const cur = await loadPayment(w.institutionId, id);
  if (!cur) throw new UserError('রসিদ পাওয়া যায়নি');
  if (cur.voided) throw new UserError('বাতিল রসিদ বদলানো যায় না — আগে ফেরত আনুন');
  checkDate(x.paidOn);
  const ch = diff(cur.p, x, L_PAYMENT);
  if (!ch.length) return 0;
  await db.update(payments).set(x).where(and(eq(payments.id, id), eq(payments.institutionId, w.institutionId)));
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'edit-payment', note: changeText(ch), detail: { ref: cur.p.receiptNo, id, changes: ch } });
  return ch.length;
}

/** বাতিল রসিদ ফেরত: টাকা আবার একই বিলগুলোতে বসে — বিলে ততটুকু বকেয়া এখনো থাকলে তবেই */
export async function unvoidPayment(w: Who, id: string) {
  const r = await withTx(async (tx) => {
    const [pay] = await tx.select().from(payments).where(and(eq(payments.id, id), eq(payments.institutionId, w.institutionId))).for('update');
    const [v] = await tx.select().from(finVoids).where(eq(finVoids.paymentId, id));
    if (!pay || !v) throw new UserError('বাতিল রসিদ পাওয়া যায়নি');
    const ids = v.lines.map((l) => l.invoiceId);
    const inv = ids.length ? await tx.select({ id: invoices.id, amount: invoices.amount, paid: invoices.paid }).from(invoices).where(inArray(invoices.id, ids)).for('update') : [];
    const bad = unvoidProblems(v.lines, new Map(inv.map((i) => [i.id, i])));
    if (bad.length) throw new UserError('ফেরত আনা গেল না — এর মধ্যে বিল বদলেছে: ' + bad.join('; '));
    for (const l of v.lines) {
      await tx.insert(paymentLines).values({ paymentId: id, invoiceId: l.invoiceId, amount: l.amount });
      await tx.update(invoices).set({ paid: sql`${invoices.paid} + ${l.amount}` }).where(eq(invoices.id, l.invoiceId));
    }
    // আগের নোট বাতিলের সময় অডিট লগে রাখা থাকে
    const [log] = await tx.select({ d: finAudit.detail }).from(finAudit)
      .where(and(eq(finAudit.institutionId, w.institutionId), eq(finAudit.action, 'void'), sql`${finAudit.detail}->>'paymentId' = ${id}`))
      .orderBy(desc(finAudit.createdAt)).limit(1);
    const note = typeof log?.d?.origNote === 'string' ? log.d.origNote : null;
    await tx.update(payments).set({ amount: v.originalAmount, note }).where(eq(payments.id, id));
    await tx.delete(finVoids).where(eq(finVoids.paymentId, id));
    return { receiptNo: pay.receiptNo, amount: v.originalAmount, reason: v.reason, studentId: pay.studentId };
  });
  await finLog({ institutionId: w.institutionId, userId: w.userId, action: 'unvoid', note: r.reason, detail: { receiptNo: r.receiptNo, amount: r.amount, studentId: r.studentId, paymentId: id } });
  return r;
}

export async function voidedReceipts(institutionId: string) {
  return db.select({ v: finVoids, no: payments.receiptNo, date: payments.paidOn, studentId: payments.studentId, who: users.name })
    .from(finVoids).innerJoin(payments, eq(payments.id, finVoids.paymentId)).leftJoin(users, eq(users.id, finVoids.createdBy))
    .where(eq(finVoids.institutionId, institutionId)).orderBy(desc(finVoids.createdAt)).limit(300);
}
