import 'server-only';
import { and, asc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { db, withTx } from '@/db';
import { classes, donations, guardians, invoices, ledgerEntries, paymentLines, payments, sections, students } from '@/db/schema';
import {
  finAccounts, finAdjustments, finAudit, finConcessions, finHeadAmounts, finHeads, finInvoiceMeta, finSalaries, finStaff,
  finTransfers, finVoids, finVoucherItems, finVouchers, type VoucherLine,
} from '@/db/schema-finance';
import { nextNumber } from './fees';
import {
  applyConcessions, fineApplies, fineRef, invoiceRef, periodFor, salaryOf, sourceOf, type Movement,
} from './finance-engine';
import { MONTHS, todayBD } from './format';
import { UserError } from './users';

export const FREQ_LABEL = { monthly: 'মাসিক', yearly: 'বার্ষিক', once: 'এককালীন' } as const;
export const KIND_LABEL = { tuition: 'বেতন', admission: 'ভর্তি', exam: 'পরীক্ষা', other: 'অন্যান্য' } as const;
export const ACCOUNT_KIND_LABEL = { cash: 'নগদ (ক্যাশ)', bank: 'ব্যাংক', mobile: 'মোবাইল ব্যাংকিং' } as const;
export const SALARY_CATEGORY = 'শিক্ষক-কর্মচারী বেতন';
export const monthLabel = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

export async function finLog(o: { institutionId: string; userId: string | null; action: string; note?: string | null; detail?: Record<string, unknown> }) {
  await db.insert(finAudit).values({ institutionId: o.institutionId, userId: o.userId, action: o.action, note: o.note ?? null, detail: o.detail ?? {} });
}

/* ================= ইনভয়েস তৈরি ================= */
/**
 * একটা খাতের ইনভয়েস — বাছাই করা শ্রেণির সব সক্রিয় শিক্ষার্থীর জন্য, ছাড় বাদ দিয়ে।
 * ref = fh:<খাত>:<সময়> — তাই দুবার চালালেও একই শিক্ষার্থীর একই সময়ের ইনভয়েস দুবার হয় না।
 * ছাড়ে পুরো টাকা মাফ হলে ইনভয়েস হয় না (মোট ছাড়ের হিসাবে থাকে)।
 */
export async function generateHeadInvoices(o: {
  institutionId: string; headId: string; year: number; month: number; classIds: string[]; userId: string;
}) {
  const [head] = await db.select().from(finHeads).where(and(eq(finHeads.id, o.headId), eq(finHeads.institutionId, o.institutionId)));
  if (!head) throw new UserError('খাত পাওয়া যায়নি');
  if (!head.active) throw new UserError('এই খাত বন্ধ আছে');
  const amounts = await db.select().from(finHeadAmounts).where(and(eq(finHeadAmounts.headId, head.id), inArray(finHeadAmounts.classId, o.classIds)));
  const amt = new Map(amounts.filter((a) => a.amount > 0).map((a) => [a.classId, a.amount]));
  if (!amt.size) throw new UserError('বাছাই করা শ্রেণিগুলোতে এই খাতের টাকা ঠিক করা নেই — আগে "ফি কাঠামো" দেখুন');

  const { period, suffix, dueDate } = periodFor(head.frequency, o.year, o.month, head.dueDay);
  const stu = await db.select({ id: students.id, classId: students.classId, discount: students.discountPct }).from(students)
    .where(and(eq(students.institutionId, o.institutionId), eq(students.status, 'active'), inArray(students.classId, [...amt.keys()])));
  if (!stu.length) return { created: 0, waived: 0, concession: 0, period };
  const cons = await db.select().from(finConcessions).where(inArray(finConcessions.studentId, stu.map((s) => s.id)));
  const byStudent = new Map<string, typeof cons>();
  cons.forEach((c) => byStudent.set(c.studentId, [...(byStudent.get(c.studentId) ?? []), c]));

  const ref = invoiceRef(head.id, period);
  const label = suffix ? `${head.name} — ${suffix}` : head.name;
  let waived = 0, concession = 0;
  const rows = stu.flatMap((s) => {
    const gross = amt.get(s.classId)!;
    const r = applyConcessions({
      gross, headId: head.id, on: dueDate, concessions: byStudent.get(s.id) ?? [],
      studentDiscountPct: s.discount, applyStudentDiscount: head.applyStudentDiscount,
    });
    if (r.net <= 0) { waived++; return []; }
    concession += r.concession;
    return [{ studentId: s.id, gross, net: r.net, concession: r.concession }];
  });

  const created = await withTx(async (tx) => {
    let n = 0;
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300);
      const ins = await tx.insert(invoices).values(chunk.map((r) => ({
        institutionId: o.institutionId, studentId: r.studentId, kind: head.kind, ref,
        label: r.concession ? `${label} (ছাড় ${r.concession})` : label, amount: r.net, dueDate,
      }))).onConflictDoNothing().returning({ id: invoices.id, studentId: invoices.studentId });
      const by = new Map(chunk.map((r) => [r.studentId, r]));
      if (ins.length) {
        await tx.insert(finInvoiceMeta).values(ins.map((x) => ({
          invoiceId: x.id, institutionId: o.institutionId, headId: head.id, period, gross: by.get(x.studentId)!.gross, concession: by.get(x.studentId)!.concession,
        })));
      }
      n += ins.length;
    }
    return n;
  });
  await finLog({ institutionId: o.institutionId, userId: o.userId, action: 'generate', detail: { head: head.name, period, classes: o.classIds.length, created, waived } });
  return { created, waived, concession, period };
}

/** বিলম্ব ফি: যেসব খাতে বিলম্ব ফি আছে, তাদের মেয়াদোত্তীর্ণ বকেয়া ইনভয়েসে একবার করে */
export async function applyLateFines(institutionId: string, userId: string) {
  const today = todayBD();
  const heads = await db.select().from(finHeads).where(and(eq(finHeads.institutionId, institutionId), sql`${finHeads.lateFine} > 0`));
  if (!heads.length) throw new UserError('কোনো খাতে বিলম্ব ফি ঠিক করা নেই');
  const hm = new Map(heads.map((h) => [h.id, h]));
  const open = await db.select({ inv: invoices, headId: finInvoiceMeta.headId }).from(invoices)
    .innerJoin(finInvoiceMeta, eq(finInvoiceMeta.invoiceId, invoices.id))
    .where(and(
      eq(invoices.institutionId, institutionId), sql`${invoices.amount} > ${invoices.paid}`, lt(invoices.dueDate, today),
      inArray(finInvoiceMeta.headId, heads.map((h) => h.id)), sql`${finInvoiceMeta.fineFor} is null`,
    ));
  const due = open.filter((x) => { const h = hm.get(x.headId!); return h && fineApplies(x.inv.dueDate, h.fineGraceDays, today); });
  const created = await withTx(async (tx) => {
    let n = 0;
    for (let i = 0; i < due.length; i += 300) {
      const chunk = due.slice(i, i + 300);
      const ins = await tx.insert(invoices).values(chunk.map((x) => ({
        institutionId, studentId: x.inv.studentId, kind: 'other' as const, ref: fineRef(x.inv.id),
        label: `বিলম্ব ফি — ${x.inv.label.replace(/ \(ছাড় \d+\)$/, '')}`, amount: hm.get(x.headId!)!.lateFine, dueDate: today,
      }))).onConflictDoNothing().returning({ id: invoices.id, ref: invoices.ref });
      if (ins.length) {
        await tx.insert(finInvoiceMeta).values(ins.map((x) => {
          const orig = x.ref.slice(5);
          const src = chunk.find((c) => c.inv.id === orig)!;
          return { invoiceId: x.id, institutionId, headId: src.headId, period: 'fine', gross: hm.get(src.headId!)!.lateFine, fineFor: orig };
        }));
      }
      n += ins.length;
    }
    return n;
  });
  await finLog({ institutionId, userId, action: 'late-fine', detail: { created, checked: open.length } });
  return created;
}

/* ================= মওকুফ ও রসিদ বাতিল ================= */
export async function waiveInvoice(o: { institutionId: string; invoiceId: string; amount: number; reason: string; userId: string }) {
  if (!Number.isInteger(o.amount) || o.amount <= 0) throw new UserError('মওকুফের টাকা সঠিক নয়');
  if (o.reason.trim().length < 3) throw new UserError('মওকুফের কারণ লিখুন');
  const r = await withTx(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(and(eq(invoices.id, o.invoiceId), eq(invoices.institutionId, o.institutionId))).for('update');
    if (!inv) throw new UserError('ইনভয়েস পাওয়া যায়নি');
    const due = inv.amount - inv.paid;
    if (o.amount > due) throw new UserError(`বকেয়া ${due} টাকা — এর বেশি মওকুফ করা যায় না`);
    await tx.update(invoices).set({ amount: inv.amount - o.amount }).where(eq(invoices.id, inv.id));
    await tx.insert(finAdjustments).values({ institutionId: o.institutionId, invoiceId: inv.id, amount: -o.amount, reason: o.reason.trim(), createdBy: o.userId });
    return inv;
  });
  await finLog({ institutionId: o.institutionId, userId: o.userId, action: 'waive', note: o.reason, detail: { invoiceId: r.id, label: r.label, amount: o.amount, studentId: r.studentId } });
  return r;
}

/**
 * রসিদ বাতিল: টাকা ইনভয়েসে ফেরত যায় (আবার বকেয়া হয়), রসিদের টাকা ০ হয়ে "বাতিল" দেখায়।
 * রসিদ নম্বর মোছে না — ধারাবাহিকতা থাকে, আর মূল তথ্য fin_voids-এ থাকে।
 */
export async function voidPayment(o: { institutionId: string; paymentId: string; reason: string; userId: string }) {
  if (o.reason.trim().length < 3) throw new UserError('বাতিলের কারণ লিখুন');
  const p = await withTx(async (tx) => {
    const [pay] = await tx.select().from(payments).where(and(eq(payments.id, o.paymentId), eq(payments.institutionId, o.institutionId))).for('update');
    if (!pay) throw new UserError('রসিদ পাওয়া যায়নি');
    const [already] = await tx.select({ id: finVoids.paymentId }).from(finVoids).where(eq(finVoids.paymentId, pay.id));
    if (already || pay.amount === 0) throw new UserError('এই রসিদ আগেই বাতিল হয়েছে');
    const lines = await tx.select({ id: paymentLines.id, invoiceId: paymentLines.invoiceId, amount: paymentLines.amount, label: invoices.label })
      .from(paymentLines).innerJoin(invoices, eq(invoices.id, paymentLines.invoiceId)).where(eq(paymentLines.paymentId, pay.id));
    for (const l of lines) {
      await tx.update(invoices).set({ paid: sql`greatest(${invoices.paid} - ${l.amount}, 0)` }).where(eq(invoices.id, l.invoiceId));
    }
    await tx.insert(finVoids).values({
      paymentId: pay.id, institutionId: o.institutionId, originalAmount: pay.amount,
      lines: lines.map((l) => ({ invoiceId: l.invoiceId, label: l.label, amount: l.amount })), reason: o.reason.trim(), createdBy: o.userId,
    });
    await tx.delete(paymentLines).where(eq(paymentLines.paymentId, pay.id));
    await tx.update(payments).set({ amount: 0, note: `বাতিল: ${o.reason.trim()}`.slice(0, 200) }).where(eq(payments.id, pay.id));
    return pay;
  });
  // paymentId ও আগের নোট রাখা থাকে — "ফেরত আনুন" করলে নোটও ফিরে আসে
  await finLog({ institutionId: o.institutionId, userId: o.userId, action: 'void', note: o.reason, detail: { receiptNo: p.receiptNo, amount: p.amount, studentId: p.studentId, paymentId: p.id, origNote: p.note } });
  return p;
}

/* ================= হিসাব ও ক্যাশ বুক ================= */
export async function loadAccounts(institutionId: string) {
  return db.select().from(finAccounts).where(eq(finAccounts.institutionId, institutionId)).orderBy(asc(finAccounts.createdAt));
}

type Account = typeof finAccounts.$inferSelect;
const sumOf = (c: unknown) => sql<number>`coalesce(sum(${c}),0)`.mapWith(Number);

/** হিসাবের ব্যালান্স একটা তারিখের শেষে (তারিখসহ) */
export async function balanceAsOf(institutionId: string, acc: Account, asOf: string) {
  if (asOf < acc.openingDate) return acc.openingBalance;
  const m = acc.methods.length ? acc.methods : ['__none__'];
  const [[p], [li], [le], [d], [ti], [to]] = await Promise.all([
    db.select({ s: sumOf(payments.amount) }).from(payments).where(and(eq(payments.institutionId, institutionId), inArray(payments.method, m), gte(payments.paidOn, acc.openingDate), lte(payments.paidOn, asOf))),
    db.select({ s: sumOf(ledgerEntries.amount) }).from(ledgerEntries).where(and(eq(ledgerEntries.institutionId, institutionId), eq(ledgerEntries.type, 'income'), inArray(ledgerEntries.method, m), gte(ledgerEntries.entryDate, acc.openingDate), lte(ledgerEntries.entryDate, asOf))),
    db.select({ s: sumOf(ledgerEntries.amount) }).from(ledgerEntries).where(and(eq(ledgerEntries.institutionId, institutionId), eq(ledgerEntries.type, 'expense'), inArray(ledgerEntries.method, m), gte(ledgerEntries.entryDate, acc.openingDate), lte(ledgerEntries.entryDate, asOf))),
    db.select({ s: sumOf(donations.amount) }).from(donations).where(and(eq(donations.institutionId, institutionId), inArray(donations.method, m), gte(donations.receivedOn, acc.openingDate), lte(donations.receivedOn, asOf))),
    db.select({ s: sumOf(finTransfers.amount) }).from(finTransfers).where(and(eq(finTransfers.toAccountId, acc.id), gte(finTransfers.date, acc.openingDate), lte(finTransfers.date, asOf))),
    db.select({ s: sumOf(finTransfers.amount) }).from(finTransfers).where(and(eq(finTransfers.fromAccountId, acc.id), gte(finTransfers.date, acc.openingDate), lte(finTransfers.date, asOf))),
  ]);
  return acc.openingBalance + p.s + li.s - le.s + d.s + ti.s - to.s;
}

/** একটা হিসাবের লেনদেন (from–to, দুই দিনসহ) — ক্যাশ বুকের জন্য */
export async function accountMovements(institutionId: string, acc: Account, from: string, to: string, base: string) {
  const start = from < acc.openingDate ? acc.openingDate : from;
  const m = acc.methods.length ? acc.methods : ['__none__'];
  const [pays, leds, dons, trs, accs] = await Promise.all([
    db.select({ id: payments.id, date: payments.paidOn, amount: payments.amount, no: payments.receiptNo, at: payments.createdAt, name: students.name })
      .from(payments).innerJoin(students, eq(students.id, payments.studentId))
      .where(and(eq(payments.institutionId, institutionId), inArray(payments.method, m), gte(payments.paidOn, start), lte(payments.paidOn, to), sql`${payments.amount} > 0`)),
    db.select({ e: ledgerEntries, v: finVouchers.voucherNo }).from(ledgerEntries).leftJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
      .where(and(eq(ledgerEntries.institutionId, institutionId), inArray(ledgerEntries.method, m), gte(ledgerEntries.entryDate, start), lte(ledgerEntries.entryDate, to))),
    db.select().from(donations).where(and(eq(donations.institutionId, institutionId), inArray(donations.method, m), gte(donations.receivedOn, start), lte(donations.receivedOn, to))),
    db.select().from(finTransfers).where(and(eq(finTransfers.institutionId, institutionId), gte(finTransfers.date, start), lte(finTransfers.date, to),
      sql`(${finTransfers.fromAccountId} = ${acc.id} or ${finTransfers.toAccountId} = ${acc.id})`)),
    loadAccounts(institutionId),
  ]);
  const an = new Map(accs.map((a) => [a.id, a.name]));
  const moves: Movement[] = [
    ...pays.map((p) => ({ date: p.date, amount: p.amount, at: p.at.getTime(), kind: 'fee', text: `ফি আদায় — ${p.name}`, ref: p.no, href: `${base}/receipts/${p.id}`, edit: `${base}/finance/edit/payment/${p.id}` })),
    ...leds.map(({ e, v }) => ({
      date: e.entryDate, amount: e.type === 'income' ? e.amount : -e.amount, at: e.createdAt.getTime(), kind: e.type,
      text: `${e.category}${e.note ? ` — ${e.note}` : ''}`, ref: v ?? undefined, href: v ? `${base}/finance/vouchers/${e.id}` : undefined,
      edit: `${base}/finance/edit/ledger/${e.id}`,
    })),
    ...dons.map((d) => ({ date: d.receivedOn, amount: d.amount, at: d.createdAt.getTime(), kind: 'donation', text: `দান — ${d.donorName}`, ref: d.receiptNo, href: `${base}/lillah/receipt/${d.id}`, edit: `${base}/finance/edit/donation/${d.id}` })),
    ...trs.map((t) => ({
      date: t.date, amount: t.toAccountId === acc.id ? t.amount : -t.amount, at: t.createdAt.getTime(), kind: 'transfer',
      text: t.toAccountId === acc.id ? `স্থানান্তর ← ${an.get(t.fromAccountId)}` : `স্থানান্তর → ${an.get(t.toAccountId)}`, ref: t.note ?? undefined,
      edit: `${base}/finance/edit/transfer/${t.id}`,
    })),
  ];
  return moves;
}

/** ক্যাশ/ব্যাংক/মোবাইল — শুরুর তিনটে হিসাব */
export async function setupDefaultAccounts(institutionId: string, userId: string) {
  const have = await loadAccounts(institutionId);
  if (have.length) throw new UserError('হিসাব আগেই আছে');
  const opening = todayBD();
  await db.insert(finAccounts).values([
    { institutionId, name: 'ক্যাশ (নগদ)', kind: 'cash', methods: ['ক্যাশ'], openingDate: opening },
    { institutionId, name: 'ব্যাংক হিসাব', kind: 'bank', methods: ['ব্যাংক'], openingDate: opening },
    { institutionId, name: 'মোবাইল ব্যাংকিং', kind: 'mobile', methods: ['বিকাশ', 'নগদ', 'রকেট'], openingDate: opening },
  ]);
  await finLog({ institutionId, userId, action: 'accounts-setup' });
}

/* ================= ব্যয়ের ভাউচার ================= */
export async function createVoucher(o: {
  institutionId: string; userId: string; type: 'income' | 'expense'; category: string; amount: number; date: string; method: string; payee: string | null; note: string | null;
  /** একাধিক লাইন / বিলের ছবি থাকলে fin_voucher_items-এ (neon-update-8.sql) */
  lines?: VoucherLine[]; fileId?: string | null;
}) {
  return withTx(async (tx) => {
    const [e] = await tx.insert(ledgerEntries).values({
      institutionId: o.institutionId, type: o.type, category: o.category, amount: o.amount, method: o.method,
      entryDate: o.date, note: o.note, createdBy: o.userId,
    }).returning();
    const y = o.date.slice(0, 4);
    const n = await nextNumber(tx, o.institutionId, `voucher-${y}`);
    const voucherNo = `${o.type === 'expense' ? 'DV' : 'CV'}-${y}-${String(n).padStart(5, '0')}`;
    await tx.insert(finVouchers).values({ ledgerEntryId: e.id, institutionId: o.institutionId, voucherNo, payee: o.payee, createdBy: o.userId });
    if ((o.lines && o.lines.length) || o.fileId) {
      await tx.insert(finVoucherItems).values({ ledgerEntryId: e.id, institutionId: o.institutionId, lines: o.lines ?? [], fileId: o.fileId ?? null });
    }
    return { entry: e, voucherNo };
  });
}

/* ================= বেতন-ভাতা ================= */
export async function generateSalarySheet(institutionId: string, month: string, userId: string) {
  const staff = await db.select().from(finStaff).where(and(eq(finStaff.institutionId, institutionId), eq(finStaff.active, true)));
  if (!staff.length) throw new UserError('আগে কর্মচারী যোগ করুন');
  const rows = staff.filter((s) => s.basic > 0 || s.allowances.length).map((s) => {
    const x = salaryOf(s.basic, s.allowances, s.deductions, 0);
    return { institutionId, staffId: s.id, month, basic: s.basic, allowances: s.allowances, deductions: s.deductions, bonus: 0, gross: x.gross, net: x.net };
  });
  const ins = rows.length ? await db.insert(finSalaries).values(rows).onConflictDoNothing().returning({ id: finSalaries.id }) : [];
  await finLog({ institutionId, userId, action: 'salary-sheet', detail: { month, created: ins.length } });
  return ins.length;
}

/** বেতন পরিশোধ: প্রতিটির জন্য আয়-ব্যয়ে ব্যয় + ভাউচার; একসাথে সব হয় বা কিছুই না */
export async function paySalaries(o: { institutionId: string; ids: string[]; method: string; date: string; userId: string }) {
  if (!o.ids.length) throw new UserError('কাউকে বাছাই করা হয়নি');
  const n = await withTx(async (tx) => {
    const rows = await tx.select({ s: finSalaries, name: finStaff.name }).from(finSalaries).innerJoin(finStaff, eq(finStaff.id, finSalaries.staffId))
      .where(and(eq(finSalaries.institutionId, o.institutionId), inArray(finSalaries.id, o.ids), eq(finSalaries.status, 'draft'))).for('update');
    const y = o.date.slice(0, 4);
    for (const { s, name } of rows) {
      if (s.net <= 0) continue;
      const [e] = await tx.insert(ledgerEntries).values({
        institutionId: o.institutionId, type: 'expense', category: SALARY_CATEGORY, amount: s.net, method: o.method,
        entryDate: o.date, note: `${name} — ${monthLabel(s.month)}`, createdBy: o.userId,
      }).returning();
      const k = await nextNumber(tx, o.institutionId, `voucher-${y}`);
      await tx.insert(finVouchers).values({ ledgerEntryId: e.id, institutionId: o.institutionId, voucherNo: `DV-${y}-${String(k).padStart(5, '0')}`, payee: name, createdBy: o.userId });
      await tx.update(finSalaries).set({ status: 'paid', paidOn: o.date, method: o.method, ledgerEntryId: e.id }).where(eq(finSalaries.id, s.id));
    }
    return rows.length;
  });
  await finLog({ institutionId: o.institutionId, userId: o.userId, action: 'salary-pay', detail: { count: n, method: o.method, date: o.date } });
  return n;
}

export async function unpaySalary(institutionId: string, id: string, userId: string) {
  await withTx(async (tx) => {
    const [s] = await tx.select().from(finSalaries).where(and(eq(finSalaries.id, id), eq(finSalaries.institutionId, institutionId))).for('update');
    if (!s || s.status !== 'paid') throw new UserError('পরিশোধিত বেতন পাওয়া যায়নি');
    if (s.ledgerEntryId) await tx.delete(ledgerEntries).where(and(eq(ledgerEntries.id, s.ledgerEntryId), eq(ledgerEntries.institutionId, institutionId)));
    await tx.update(finSalaries).set({ status: 'draft', paidOn: null, method: null, ledgerEntryId: null }).where(eq(finSalaries.id, s.id));
  });
  await finLog({ institutionId, userId, action: 'salary-unpay', detail: { id } });
}

/* ================= বকেয়া ================= */
/** সব খোলা ইনভয়েস (শিক্ষার্থী সক্রিয়) — বকেয়া পাতা ও CSV দুটোতেই */
export async function openDues(institutionId: string) {
  return db.select({
    inv: { id: invoices.id, label: invoices.label, amount: invoices.amount, paid: invoices.paid, dueDate: invoices.dueDate },
    sid: students.id, name: students.name, roll: students.roll, code: students.code, classId: classes.id, cls: classes.name, order: classes.sortOrder,
    sec: sections.name, guardian: guardians.name, phone: guardians.phone,
  })
    .from(invoices)
    .innerJoin(students, eq(students.id, invoices.studentId))
    .innerJoin(classes, eq(classes.id, students.classId))
    .innerJoin(sections, eq(sections.id, students.sectionId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(eq(invoices.institutionId, institutionId), sql`${invoices.amount} > ${invoices.paid}`, eq(students.status, 'active')))
    .orderBy(asc(classes.sortOrder), asc(students.roll), asc(invoices.dueDate));
}

/* ================= আয়-ব্যয় বিবরণী ================= */
const FUND_LABEL: Record<string, string> = { lillah: 'লিল্লাহ', zakat: 'যাকাত', sadaqah: 'সদকা', general: 'সাধারণ দান' };

/** একটা সময়ের আয়-ব্যয় বিবরণী — ফি খাতভিত্তিক (রসিদের লাইন থেকে), অন্য আয়, দান, ব্যয় */
export async function incomeStatement(institutionId: string, from: string, to: string) {
  const [lines, heads, ledger, dons] = await Promise.all([
    db.select({ ref: invoices.ref, kind: invoices.kind, s: sql<number>`sum(${paymentLines.amount})`.mapWith(Number) })
      .from(paymentLines).innerJoin(payments, eq(payments.id, paymentLines.paymentId)).innerJoin(invoices, eq(invoices.id, paymentLines.invoiceId))
      .where(and(eq(payments.institutionId, institutionId), gte(payments.paidOn, from), lte(payments.paidOn, to)))
      .groupBy(invoices.ref, invoices.kind),
    db.select({ id: finHeads.id, name: finHeads.name }).from(finHeads).where(eq(finHeads.institutionId, institutionId)),
    db.select({ type: ledgerEntries.type, category: ledgerEntries.category, s: sql<number>`sum(${ledgerEntries.amount})`.mapWith(Number) })
      .from(ledgerEntries).where(and(eq(ledgerEntries.institutionId, institutionId), gte(ledgerEntries.entryDate, from), lte(ledgerEntries.entryDate, to)))
      .groupBy(ledgerEntries.type, ledgerEntries.category),
    db.select({ fund: donations.fund, s: sql<number>`sum(${donations.amount})`.mapWith(Number) })
      .from(donations).where(and(eq(donations.institutionId, institutionId), gte(donations.receivedOn, from), lte(donations.receivedOn, to)))
      .groupBy(donations.fund),
  ]);
  const hn = new Map(heads.map((h) => [h.id, h.name]));
  const fee = new Map<string, { label: string; amount: number }>();
  for (const l of lines) {
    const src = sourceOf(l.ref, l.kind, hn);
    const x = fee.get(src.key) ?? { label: src.label, amount: 0 };
    x.amount += l.s;
    fee.set(src.key, x);
  }
  const sort = <T extends { amount: number }>(a: T[]) => a.sort((x, y) => y.amount - x.amount);
  const feeBySource = sort([...fee.values()]);
  const otherIncome = sort(ledger.filter((l) => l.type === 'income').map((l) => ({ label: l.category, amount: l.s })));
  const donationsByFund = sort(dons.map((d) => ({ label: FUND_LABEL[d.fund] ?? d.fund, amount: d.s })));
  const expenses = sort(ledger.filter((l) => l.type === 'expense').map((l) => ({ label: l.category, amount: l.s })));
  const sum = (a: { amount: number }[]) => a.reduce((s, x) => s + x.amount, 0);
  const income = sum(feeBySource) + sum(otherIncome) + sum(donationsByFund);
  return { feeBySource, otherIncome, donationsByFund, expenses, totals: { fee: sum(feeBySource), other: sum(otherIncome), donations: sum(donationsByFund), income, expense: sum(expenses), net: income - sum(expenses) } };
}
