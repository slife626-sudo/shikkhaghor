/**
 * হিসাব কেন্দ্র (উন্নত ফিন্যান্স) — নতুন টেবিল।
 * আগের invoices / payments / ledger_entries / donations টেবিলের কাঠামো বদলানো হয়নি;
 * নতুন ইনভয়েস, ব্যয় ও বেতন ওই টেবিলগুলোতেই লেখা হয়, তাই আগের সব পাতা ও রিপোর্ট আগের মতো চলে।
 * Neon-এ টেবিল তৈরি: neon-update-5.sql (অথবা npm run db:push)।
 */
import {
  boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { classes, files, institutions, invoices, ledgerEntries, memberships, payments, students, users } from './schema';

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

export type FeeFrequency = 'monthly' | 'yearly' | 'once';
export type InvoiceKindName = 'tuition' | 'admission' | 'exam' | 'other';
export type ConcessionMode = 'pct' | 'fixed';
export type AccountKind = 'cash' | 'bank' | 'mobile';
export type SalaryLine = { label: string; amount: number };
export type SalaryStatus = 'draft' | 'paid';

/* ---------- ফি কাঠামো ---------- */
export const finHeads = pgTable('fin_heads', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** invoices.kind-এ যা বসবে */
  kind: text('kind').$type<InvoiceKindName>().notNull().default('other'),
  frequency: text('frequency').$type<FeeFrequency>().notNull().default('monthly'),
  /** মাসের কত তারিখে দেয় */
  dueDay: integer('due_day').notNull().default(10),
  /** বিলম্ব ফি (টাকা) — ০ হলে নেই */
  lateFine: integer('late_fine').notNull().default(0),
  /** শেষ তারিখের পর কত দিন ছাড় দিয়ে বিলম্ব ফি */
  fineGraceDays: integer('fine_grace_days').notNull().default(0),
  /** শিক্ষার্থীর সাধারণ "বেতনে ছাড় %" এই খাতেও খাটবে কিনা */
  applyStudentDiscount: boolean('apply_student_discount').notNull().default(false),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('fin_heads_inst').on(t.institutionId)]);

/** খাত × শ্রেণি → টাকা */
export const finHeadAmounts = pgTable('fin_head_amounts', {
  headId: uuid('head_id').notNull().references(() => finHeads.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
}, (t) => [primaryKey({ columns: [t.headId, t.classId] })]);

/** ছাড় ও বৃত্তি — headId null হলে সব খাতে */
export const finConcessions = pgTable('fin_concessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  headId: uuid('head_id').references(() => finHeads.id, { onDelete: 'cascade' }),
  mode: text('mode').$type<ConcessionMode>().notNull().default('pct'),
  value: integer('value').notNull(),
  reason: text('reason').notNull(),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_concessions_student').on(t.studentId), index('fin_concessions_inst').on(t.institutionId)]);

/** হিসাব কেন্দ্র থেকে তৈরি ইনভয়েসের বাড়তি তথ্য: কোন খাত, মূল টাকা, ছাড় */
export const finInvoiceMeta = pgTable('fin_invoice_meta', {
  invoiceId: uuid('invoice_id').primaryKey().references(() => invoices.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  headId: uuid('head_id').references(() => finHeads.id, { onDelete: 'set null' }),
  period: text('period').notNull(),
  gross: integer('gross').notNull(),
  concession: integer('concession').notNull().default(0),
  /** বিলম্ব ফি হলে মূল ইনভয়েস */
  fineFor: uuid('fine_for').references(() => invoices.id, { onDelete: 'set null' }),
}, (t) => [index('fin_invoice_meta_inst').on(t.institutionId)]);

/** মওকুফ বা বাড়তি চার্জ — invoices.amount এই পরিমাণ বদলায় */
export const finAdjustments = pgTable('fin_adjustments', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  /** ঋণাত্মক = মওকুফ, ধনাত্মক = বাড়তি */
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_adjustments_inst').on(t.institutionId, t.createdAt)]);

/** বাতিল রসিদ — রসিদ নম্বর থেকে যায় (ধারাবাহিকতা), টাকা ইনভয়েসে ফেরত যায় */
export const finVoids = pgTable('fin_voids', {
  paymentId: uuid('payment_id').primaryKey().references(() => payments.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  originalAmount: integer('original_amount').notNull(),
  lines: jsonb('lines').$type<{ invoiceId: string; label: string; amount: number }[]>().notNull(),
  reason: text('reason').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_voids_inst').on(t.institutionId)]);

/* ---------- হিসাব (ক্যাশ / ব্যাংক / মোবাইল) ---------- */
export const finAccounts = pgTable('fin_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').$type<AccountKind>().notNull().default('cash'),
  /** কোন কোন "মাধ্যম" এই হিসাবে পড়ে (যেমন ['বিকাশ','নগদ']) */
  methods: jsonb('methods').$type<string[]>().notNull().default([]),
  accountNo: text('account_no'),
  openingBalance: integer('opening_balance').notNull().default(0),
  openingDate: date('opening_date').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index('fin_accounts_inst').on(t.institutionId)]);

/** এক হিসাব থেকে আরেক হিসাবে (যেমন ক্যাশ ব্যাংকে জমা) */
export const finTransfers = pgTable('fin_transfers', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  fromAccountId: uuid('from_account_id').notNull().references(() => finAccounts.id, { onDelete: 'cascade' }),
  toAccountId: uuid('to_account_id').notNull().references(() => finAccounts.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  date: date('date').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_transfers_inst_date').on(t.institutionId, t.date)]);

/** দিনশেষের ক্যাশ গোনা */
export const finClosings = pgTable('fin_closings', {
  accountId: uuid('account_id').notNull().references(() => finAccounts.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  expected: integer('expected').notNull(),
  counted: integer('counted').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.accountId, t.date] })]);

/** ব্যয়ের ভাউচার — ledger_entries-এর সাথে ১:১ */
export const finVouchers = pgTable('fin_vouchers', {
  ledgerEntryId: uuid('ledger_entry_id').primaryKey().references(() => ledgerEntries.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  voucherNo: text('voucher_no').notNull(),
  payee: text('payee'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('fin_vouchers_inst_no').on(t.institutionId, t.voucherNo)]);

export type VoucherLine = { label: string; qty: string; amount: number };

/**
 * ভাউচারের লাইন (বিবরণ, পরিমাণ, টাকা) ও বিলের ছবি — আলাদা টেবিলে, যাতে পুরোনো ভাউচার ও পাতা কিছু না বদলায়।
 * না থাকলে = এক লাইনের সাধারণ ভাউচার; থাকলে মোট টাকা = লাইনের যোগফল। neon-update-8.sql
 */
export const finVoucherItems = pgTable('fin_voucher_items', {
  ledgerEntryId: uuid('ledger_entry_id').primaryKey().references(() => ledgerEntries.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  lines: jsonb('lines').$type<VoucherLine[]>().notNull().default([]),
  fileId: uuid('file_id').references(() => files.id, { onDelete: 'set null' }),
});

/**
 * খরচ/আয়ের আবেদন — অনুমোদনের ধাপ চালু থাকলে (কনফিগারেশন → হিসাব) হিসাবরক্ষক এখানে লেখেন,
 * অনুমোদন হলে তবেই আসল ভাউচার (ledger_entries + fin_vouchers) হয়; তাই অপেক্ষমাণ খরচ কোনো হিসাবে পড়ে না।
 */
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export const finVoucherRequests = pgTable('fin_voucher_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  type: text('type').$type<'income' | 'expense'>().notNull().default('expense'),
  category: text('category').notNull(),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  date: date('date').notNull(),
  payee: text('payee'),
  note: text('note'),
  lines: jsonb('lines').$type<VoucherLine[]>().notNull().default([]),
  fileId: uuid('file_id').references(() => files.id, { onDelete: 'set null' }),
  status: text('status').$type<RequestStatus>().notNull().default('pending'),
  requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decisionNote: text('decision_note'),
  ledgerEntryId: uuid('ledger_entry_id').references(() => ledgerEntries.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_vreq_inst').on(t.institutionId, t.status)]);

/* ---------- শিক্ষার্থী ছাড়া অন্যদের বিল (হল ভাড়া, বই বিক্রি, দোকান ভাড়া…) ---------- */
export const finParties = pgTable('fin_parties', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone'),
  address: text('address'),
  createdAt: createdAt(),
}, (t) => [index('fin_parties_inst').on(t.institutionId)]);

export type BillStatus = 'open' | 'paid' | 'cancelled';
export const finBills = pgTable('fin_bills', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  partyId: uuid('party_id').notNull().references(() => finParties.id),
  billNo: text('bill_no').notNull(),
  /** আয়ের খাত — আদায় হলে আয়-ব্যয়ে এই খাতে পড়ে */
  category: text('category').notNull(),
  date: date('date').notNull(),
  dueDate: date('due_date'),
  lines: jsonb('lines').$type<VoucherLine[]>().notNull().default([]),
  amount: integer('amount').notNull(),
  paid: integer('paid').notNull().default(0),
  status: text('status').$type<BillStatus>().notNull().default('open'),
  note: text('note'),
  cancelReason: text('cancel_reason'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('fin_bills_inst_no').on(t.institutionId, t.billNo), index('fin_bills_inst_date').on(t.institutionId, t.date)]);

/** বিলের টাকা আদায় — প্রতিটির সাথে আয়-ব্যয়ে একটা আয় (ledger_entry_id), তাই ক্যাশ বুক ও রিপোর্টে নিজে থেকে পড়ে */
export const finBillPayments = pgTable('fin_bill_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  billId: uuid('bill_id').notNull().references(() => finBills.id, { onDelete: 'cascade' }),
  receiptNo: text('receipt_no').notNull(),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  trxId: text('trx_id'),
  paidOn: date('paid_on').notNull(),
  note: text('note'),
  ledgerEntryId: uuid('ledger_entry_id').references(() => ledgerEntries.id, { onDelete: 'set null' }),
  /** বাতিল হলে: আয়-ব্যয় থেকে সরে, বিলের টাকা আবার বকেয়া; সারিটা কারণসহ থাকে */
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  voidReason: text('void_reason'),
  receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('fin_billpay_inst_no').on(t.institutionId, t.receiptNo), index('fin_billpay_bill').on(t.billId)]);

/** বার্ষিক বাজেট — খাতভিত্তিক */
export const finBudgets = pgTable('fin_budgets', {
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  year: integer('year').notNull(),
  type: text('type').$type<'income' | 'expense'>().notNull(),
  category: text('category').notNull(),
  amount: integer('amount').notNull(),
}, (t) => [primaryKey({ columns: [t.institutionId, t.year, t.type, t.category] })]);

/* ---------- বেতন-ভাতা ---------- */
export const finStaff = pgTable('fin_staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  membershipId: uuid('membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  designation: text('designation'),
  phone: text('phone'),
  basic: integer('basic').notNull().default(0),
  allowances: jsonb('allowances').$type<SalaryLine[]>().notNull().default([]),
  deductions: jsonb('deductions').$type<SalaryLine[]>().notNull().default([]),
  payAccount: text('pay_account'),
  joinDate: date('join_date'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index('fin_staff_inst').on(t.institutionId)]);

export const finSalaries = pgTable('fin_salaries', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id').notNull().references(() => finStaff.id, { onDelete: 'cascade' }),
  /** 'YYYY-MM' */
  month: text('month').notNull(),
  basic: integer('basic').notNull(),
  allowances: jsonb('allowances').$type<SalaryLine[]>().notNull().default([]),
  deductions: jsonb('deductions').$type<SalaryLine[]>().notNull().default([]),
  bonus: integer('bonus').notNull().default(0),
  gross: integer('gross').notNull(),
  net: integer('net').notNull(),
  status: text('status').$type<SalaryStatus>().notNull().default('draft'),
  paidOn: date('paid_on'),
  method: text('method'),
  ledgerEntryId: uuid('ledger_entry_id').references(() => ledgerEntries.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('fin_salaries_staff_month').on(t.staffId, t.month), index('fin_salaries_inst_month').on(t.institutionId, t.month)]);

/**
 * বাতিল করা লেনদেন — আয়-ব্যয়/ভাউচার, স্থানান্তর ও দান।
 * বাতিল করলে মূল সারি এখানে পুরোটা (data) রেখে মূল টেবিল থেকে সরে যায়, তাই সব রিপোর্ট আর ক্যাশ বুক নিজে থেকেই তাকে বাদ দেয়।
 * "ফেরত আনুন" চাপলে একই id দিয়ে মূল টেবিলে ফিরে যায়। ফি-র রসিদ বাতিল আগের মতো fin_voids-এ।
 * Neon-এ টেবিল তৈরি: neon-update-7.sql
 */
export type TrashKind = 'ledger' | 'transfer' | 'donation';
export const finTrash = pgTable('fin_trash', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<TrashKind>().notNull(),
  recordId: uuid('record_id').notNull(),
  /** তালিকায় দেখানোর লেখা, যেমন "DV-2026-00012 · বিদ্যুৎ বিল" */
  label: text('label').notNull(),
  amount: integer('amount').notNull(),
  recordDate: date('record_date'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  reason: text('reason').notNull(),
  deletedBy: uuid('deleted_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('fin_trash_inst').on(t.institutionId, t.createdAt), uniqueIndex('fin_trash_record').on(t.kind, t.recordId)]);

/** হিসাব কেন্দ্রের অডিট লগ */
export const finAudit = pgTable('fin_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  note: text('note'),
  detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('fin_audit_inst').on(t.institutionId, t.createdAt)]);
