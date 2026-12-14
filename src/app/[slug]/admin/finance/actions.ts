'use server';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { classes, memberships, students } from '@/db/schema';
import {
  finAccounts, finBudgets, finClosings, finConcessions, finHeadAmounts, finHeads, finInvoiceMeta, finSalaries, finStaff, finTransfers,
  type AccountKind, type ConcessionMode, type FeeFrequency, type InvoiceKindName, type VoucherLine,
} from '@/db/schema-finance';
import {
  applyLateFines, balanceAsOf, createVoucher, finLog, generateHeadInvoices, generateSalarySheet, paySalaries,
  setupDefaultAccounts, unpaySalary, voidPayment, waiveInvoice,
} from '@/lib/finance';
import { ascii, parseLines, parseTaka, salaryOf } from '@/lib/finance-engine';
import { normalizePhone, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getConfig } from '@/lib/config';
import { isMissingTable } from '@/lib/db-ready';
import { cleanLines, linesTotal, needsLines } from '@/lib/fin-lines';
import { need, permsFor } from '@/lib/perms-server';
import { approveRequest, createRequest, ownImage, rejectRequest } from '@/lib/voucher-extra';
import { requireMember } from '@/lib/tenant';
import { PAYMENT_METHODS } from '@/lib/terms';
import { errorText, UserError } from '@/lib/users';

const F = (slug: string) => `${instBase(slug)}/admin/finance`;

async function run(slug: string, back: string, fn: () => Promise<string>) {
  let ok = '', error = '';
  try { ok = await fn(); } catch (e) { error = e instanceof UserError ? e.message : e instanceof Error && /লাইন|টাকা সঠিক/.test(e.message) ? e.message : errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + (back.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + encodeURIComponent(ok)));
}

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? '').trim().slice(0, max);
function int(fd: FormData, k: string, { min = 0, max = 100_000_000, label = 'টাকা', required = true } = {}) {
  const v = parseTaka(fd.get(k));
  if (v == null) { if (required) throw new UserError(`${label} দিন`); return null; }
  if (!Number.isInteger(v) || v < min || v > max) throw new UserError(`${label} সঠিক নয়`);
  return v;
}
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const method = (fd: FormData) => {
  const m = str(fd, 'method', 20) || 'ক্যাশ';
  if (!(PAYMENT_METHODS as readonly string[]).includes(m)) throw new UserError('মাধ্যম সঠিক নয়');
  return m;
};

/* ================= ফি কাঠামো ================= */
export async function saveHead(slug: string, headId: string | null, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/structure`, async () => {
    const name = str(fd, 'name', 60);
    if (name.length < 2) throw new UserError('খাতের নাম দিন');
    const kind = str(fd, 'kind') as InvoiceKindName;
    const frequency = str(fd, 'frequency') as FeeFrequency;
    if (!['tuition', 'admission', 'exam', 'other'].includes(kind)) throw new UserError('ধরন সঠিক নয়');
    if (!['monthly', 'yearly', 'once'].includes(frequency)) throw new UserError('কতদিন পরপর — সঠিক নয়');
    const v = {
      name, kind, frequency,
      dueDay: int(fd, 'dueDay', { min: 1, max: 31, label: 'শেষ তারিখ' })!,
      lateFine: int(fd, 'lateFine', { max: 100_000, label: 'বিলম্ব ফি', required: false }) ?? 0,
      fineGraceDays: int(fd, 'fineGraceDays', { max: 365, label: 'ছাড়ের দিন', required: false }) ?? 0,
      applyStudentDiscount: fd.get('applyStudentDiscount') === 'on',
      sortOrder: int(fd, 'sortOrder', { max: 999, label: 'ক্রম', required: false }) ?? 0,
    };
    if (headId) {
      await db.update(finHeads).set(v).where(and(eq(finHeads.id, headId), eq(finHeads.institutionId, inst.id)));
    } else {
      await db.insert(finHeads).values({ ...v, institutionId: inst.id });
    }
    await finLog({ institutionId: inst.id, userId: session.uid, action: headId ? 'head-edit' : 'head-add', detail: v });
    return 'খাত সেভ হয়েছে';
  });
}

export async function toggleHead(slug: string, headId: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/structure`, async () => {
    const [h] = await db.update(finHeads).set({ active: sql`not ${finHeads.active}` })
      .where(and(eq(finHeads.id, headId), eq(finHeads.institutionId, inst.id))).returning();
    if (!h) throw new UserError('খাত পাওয়া যায়নি');
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'head-toggle', detail: { name: h.name, active: h.active } });
    return h.active ? 'খাত চালু হয়েছে' : 'খাত বন্ধ হয়েছে';
  });
}

export async function deleteHead(slug: string, headId: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/structure`, async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(finInvoiceMeta).where(eq(finInvoiceMeta.headId, headId));
    if (n) throw new UserError('এই খাতে ইনভয়েস তৈরি হয়েছে — মোছা যাবে না, বন্ধ করে রাখুন');
    const [h] = await db.delete(finHeads).where(and(eq(finHeads.id, headId), eq(finHeads.institutionId, inst.id))).returning();
    if (h) await finLog({ institutionId: inst.id, userId: session.uid, action: 'head-delete', detail: { name: h.name } });
    return 'মোছা হয়েছে';
  });
}

export async function saveHeadAmounts(slug: string, headId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/structure?h=${headId}`, async () => {
    const [h] = await db.select().from(finHeads).where(and(eq(finHeads.id, headId), eq(finHeads.institutionId, inst.id)));
    if (!h) throw new UserError('খাত পাওয়া যায়নি');
    // নিষ্ক্রিয় শ্রেণি ফর্মে থাকে না — তাদের আগের টাকা যেমন ছিল তেমনই রাখা হয়
    const off = new Set(getConfig(inst.site, inst.type).inactiveClasses);
    const cls = (await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id) })).filter((c) => !off.has(c.id));
    const rows = cls.map((c) => ({ c, v: int(fd, `a_${c.id}`, { label: `${c.name}-এর টাকা`, required: false }) }));
    const kept = (await db.select().from(finHeadAmounts).where(eq(finHeadAmounts.headId, h.id))).filter((a) => off.has(a.classId))
      .map((a) => ({ headId: a.headId, classId: a.classId, institutionId: a.institutionId, amount: a.amount }));
    const put = [...rows.filter((r) => r.v != null && r.v > 0).map((r) => ({ headId: h.id, classId: r.c.id, institutionId: inst.id, amount: r.v! })), ...kept];
    await db.delete(finHeadAmounts).where(eq(finHeadAmounts.headId, h.id));
    if (put.length) await db.insert(finHeadAmounts).values(put);
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'head-amounts', detail: { name: h.name, classes: put.length } });
    return `${put.length}টি শ্রেণির টাকা সেভ হয়েছে`;
  });
}

/* ================= ইনভয়েস তৈরি ও বিলম্ব ফি ================= */
export async function generateInvoices(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  await run(slug, `${F(slug)}/generate`, async () => {
    const ym = str(fd, 'ym');
    if (!/^\d{4}-\d{2}$/.test(ym)) throw new UserError('মাস বাছুন');
    const classIds = fd.getAll('cls').map(String);
    if (!classIds.length) throw new UserError('অন্তত একটা শ্রেণি বাছুন');
    const r = await generateHeadInvoices({ institutionId: inst.id, headId: str(fd, 'head'), year: +ym.slice(0, 4), month: +ym.slice(5, 7), classIds, userId: session.uid });
    return `${r.created}টি নতুন ইনভয়েস তৈরি হয়েছে` + (r.waived ? ` · ${r.waived} জনের পুরো ছাড়` : '') + (r.concession ? ` · মোট ছাড় ৳${r.concession}` : '');
  });
}

export async function addLateFines(slug: string) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  await run(slug, `${F(slug)}/generate`, async () => `${await applyLateFines(inst.id, session.uid)}টি বিলম্ব ফি যোগ হয়েছে`);
}

/* ================= ছাড় ও বৃত্তি ================= */
export async function addConcession(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/concessions`, async () => {
    const code = ascii(str(fd, 'code', 40));
    const st = await db.query.students.findFirst({ where: and(eq(students.institutionId, inst.id), eq(students.code, code)) });
    if (!st) throw new UserError('এই আইডির শিক্ষার্থী পাওয়া যায়নি');
    const mode = str(fd, 'mode') as ConcessionMode;
    if (mode !== 'pct' && mode !== 'fixed') throw new UserError('ছাড়ের ধরন বাছুন');
    const value = int(fd, 'value', { min: 1, max: mode === 'pct' ? 100 : 1_000_000, label: mode === 'pct' ? 'ছাড় (%)' : 'ছাড়ের টাকা' })!;
    const reason = str(fd, 'reason', 100);
    if (reason.length < 2) throw new UserError('কারণ লিখুন (যেমন এতিম, মেধা বৃত্তি)');
    const fromDate = str(fd, 'fromDate') || todayBD();
    const toDate = str(fd, 'toDate') || null;
    if (!isDate(fromDate) || (toDate && (!isDate(toDate) || toDate < fromDate))) throw new UserError('তারিখ সঠিক নয়');
    const headId = str(fd, 'head') || null;
    if (headId) {
      const [h] = await db.select({ id: finHeads.id }).from(finHeads).where(and(eq(finHeads.id, headId), eq(finHeads.institutionId, inst.id)));
      if (!h) throw new UserError('খাত পাওয়া যায়নি');
    }
    await db.insert(finConcessions).values({ institutionId: inst.id, studentId: st.id, headId, mode, value, reason, fromDate, toDate, createdBy: session.uid });
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'concession-add', note: reason, detail: { student: st.name, code, mode, value, headId } });
    return `${st.name}-এর ছাড় যোগ হয়েছে — পরের ইনভয়েস থেকে কাটা হবে`;
  });
}

export async function endConcession(slug: string, id: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/concessions`, async () => {
    const [c] = await db.select().from(finConcessions).where(and(eq(finConcessions.id, id), eq(finConcessions.institutionId, inst.id)));
    if (!c) throw new UserError('পাওয়া যায়নি');
    const today = todayBD();
    if (c.fromDate >= today) await db.delete(finConcessions).where(eq(finConcessions.id, c.id));
    else await db.update(finConcessions).set({ toDate: today }).where(eq(finConcessions.id, c.id));
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'concession-end', note: c.reason, detail: { id } });
    return 'ছাড় বন্ধ হয়েছে';
  });
}

/* ================= মওকুফ ও রসিদ বাতিল ================= */
export async function waive(slug: string, studentId: string, invoiceId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/statement/${studentId}`, async () => {
    const amount = int(fd, 'amount', { min: 1, label: 'মওকুফের টাকা' })!;
    await waiveInvoice({ institutionId: inst.id, invoiceId, amount, reason: str(fd, 'reason'), userId: session.uid });
    return `৳${amount} মওকুফ হয়েছে`;
  });
}

export async function voidReceipt(slug: string, studentId: string, paymentId: string, fd: FormData) {
  // কে বাতিল করতে পারবেন: কনফিগারেশন → অনুমতি
  const pm = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session } = pm;
  await run(slug, `${F(slug)}/statement/${studentId}`, async () => {
    need(pm, 'finVoid');
    const p = await voidPayment({ institutionId: inst.id, paymentId, reason: str(fd, 'reason'), userId: session.uid });
    return `রসিদ ${p.receiptNo} বাতিল হয়েছে, টাকা আবার বকেয়ায় ফিরেছে`;
  });
}

/* ================= হিসাব, স্থানান্তর, ক্লোজিং ================= */
export async function setupAccounts(slug: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/accounts`, async () => { await setupDefaultAccounts(inst.id, session.uid); return 'তিনটি হিসাব তৈরি হয়েছে — শুরুর ব্যালান্স বসিয়ে দিন'; });
}

export async function saveAccount(slug: string, id: string | null, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/accounts`, async () => {
    const name = str(fd, 'name', 60);
    if (name.length < 2) throw new UserError('হিসাবের নাম দিন');
    const kind = str(fd, 'kind') as AccountKind;
    if (!['cash', 'bank', 'mobile'].includes(kind)) throw new UserError('ধরন সঠিক নয়');
    const methods = fd.getAll('methods').map(String).filter((m) => (PAYMENT_METHODS as readonly string[]).includes(m));
    const others = (await db.select().from(finAccounts).where(eq(finAccounts.institutionId, inst.id))).filter((a) => a.id !== id);
    const clash = methods.filter((m) => others.some((a) => a.methods.includes(m)));
    if (clash.length) throw new UserError(`"${clash.join(', ')}" আগেই অন্য হিসাবে আছে — একটা মাধ্যম একটাই হিসাবে`);
    const openingDate = str(fd, 'openingDate');
    if (!isDate(openingDate)) throw new UserError('শুরুর তারিখ দিন');
    const v = {
      name, kind, methods, openingDate, accountNo: str(fd, 'accountNo', 40) || null,
      openingBalance: int(fd, 'openingBalance', { min: -100_000_000, label: 'শুরুর ব্যালান্স', required: false }) ?? 0,
      active: id ? fd.get('active') === 'on' : true,
    };
    if (id) await db.update(finAccounts).set(v).where(and(eq(finAccounts.id, id), eq(finAccounts.institutionId, inst.id)));
    else await db.insert(finAccounts).values({ ...v, institutionId: inst.id });
    await finLog({ institutionId: inst.id, userId: session.uid, action: id ? 'account-edit' : 'account-add', detail: v });
    return 'হিসাব সেভ হয়েছে';
  });
}

export async function transfer(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  await run(slug, `${F(slug)}/accounts`, async () => {
    const from = str(fd, 'from'), to = str(fd, 'to');
    if (!from || !to || from === to) throw new UserError('দুটো আলাদা হিসাব বাছুন');
    const accs = await db.select().from(finAccounts).where(eq(finAccounts.institutionId, inst.id));
    const fa = accs.find((a) => a.id === from), ta = accs.find((a) => a.id === to);
    if (!fa || !ta) throw new UserError('হিসাব পাওয়া যায়নি');
    const amount = int(fd, 'amount', { min: 1 })!;
    const date = str(fd, 'date') || todayBD();
    if (!isDate(date) || date > todayBD()) throw new UserError('তারিখ সঠিক নয়');
    const bal = await balanceAsOf(inst.id, fa, date);
    if (amount > bal && fd.get('force') !== '1') throw new UserError(`${fa.name}-এ ওই দিন ব্যালান্স ৳${bal} — বেশি পাঠাতে "তবুও" টিক দিন`);
    await db.insert(finTransfers).values({ institutionId: inst.id, fromAccountId: fa.id, toAccountId: ta.id, amount, date, note: str(fd, 'note') || null, createdBy: session.uid });
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'transfer', detail: { from: fa.name, to: ta.name, amount, date } });
    return `৳${amount} ${fa.name} থেকে ${ta.name}-এ গেছে`;
  });
}

export async function closeDay(slug: string, accountId: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  const date = str(fd, 'date') || todayBD();
  await run(slug, `${F(slug)}/cashbook?a=${accountId}&from=${date}&to=${date}`, async () => {
    const [acc] = await db.select().from(finAccounts).where(and(eq(finAccounts.id, accountId), eq(finAccounts.institutionId, inst.id)));
    if (!acc) throw new UserError('হিসাব পাওয়া যায়নি');
    if (!isDate(date) || date > todayBD()) throw new UserError('তারিখ সঠিক নয়');
    const counted = int(fd, 'counted', { min: 0, label: 'গোনা টাকা' })!;
    const expected = await balanceAsOf(inst.id, acc, date);
    const note = str(fd, 'note') || null;
    await db.insert(finClosings).values({ accountId: acc.id, date, institutionId: inst.id, expected, counted, note, createdBy: session.uid })
      .onConflictDoUpdate({ target: [finClosings.accountId, finClosings.date], set: { expected, counted, note, createdBy: session.uid } });
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'closing', note, detail: { account: acc.name, date, expected, counted, diff: counted - expected } });
    const diff = counted - expected;
    return diff === 0 ? 'ক্লোজিং সেভ হয়েছে — হিসাব মিলেছে' : `ক্লোজিং সেভ হয়েছে — ${diff > 0 ? 'বেশি' : 'কম'} ৳${Math.abs(diff)}`;
  });
}

/* ================= ভাউচার ================= */
/**
 * নতুন ভাউচার। কনফিগারেশন → হিসাব অনুযায়ী:
 * - একাধিক লাইন থাকলে মোট টাকা = লাইনের যোগফল; বিলের ছবি যুক্ত করা যায়;
 * - অনুমোদনের ধাপ চালু থাকলে (আর লেখক নিজে অনুমোদক না হলে) আগে "আবেদন" হয়, অনুমোদনের পর ভাউচার।
 */
export async function addVoucher(slug: string, fd: FormData) {
  const pm = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session, role, cfg } = pm;
  let id = '', ok = '', error = '';
  try {
    const type = str(fd, 'type') === 'income' ? 'income' : 'expense';
    const category = str(fd, 'category', 60);
    if (category.length < 2) throw new UserError('খাত লিখুন');
    let lines: VoucherLine[] = [];
    if (cfg.finance.voucherLines && fd.get('lines') != null) {
      try { lines = cleanLines(fd.get('lines')); } catch (e) { throw new UserError(e instanceof Error ? e.message : 'লাইন সঠিক নয়'); }
    }
    const amount = lines.length ? linesTotal(lines) : int(fd, 'amount', { min: 1 })!;
    if (amount < 1) throw new UserError('টাকা দিন');
    const date = str(fd, 'date') || todayBD();
    if (!isDate(date) || date > todayBD()) throw new UserError('ভবিষ্যতের তারিখ দেওয়া যাবে না');
    const fileId = cfg.finance.voucherPhoto ? await ownImage(inst.id, str(fd, 'photoFileId', 40)) : null;
    const keep = needsLines(lines) ? lines : [];
    // এক লাইনের হলে বিবরণটাই নোট (আগের মতো)
    const note = str(fd, 'note') || (lines.length === 1 ? lines[0].label : '') || null;
    const x = { type, category, amount, date, method: method(fd), payee: str(fd, 'payee', 80) || null, note } as const;

    const needApproval = cfg.finance.approval === 'all' || (cfg.finance.approval === 'accountant' && role === 'accountant');
    if (needApproval && !pm.canApprove) {
      await createRequest(inst.id, session.uid, { ...x, lines: keep, fileId });
      ok = `খরচের আবেদন জমা হয়েছে (৳${amount}) — অনুমোদন হলে ভাউচার নম্বর পাবে`;
    } else {
      const r = await createVoucher({ institutionId: inst.id, userId: session.uid, ...x, lines: keep, fileId });
      id = r.entry.id;
      ok = `ভাউচার ${r.voucherNo} তৈরি হয়েছে`;
      await finLog({ institutionId: inst.id, userId: session.uid, action: 'voucher', detail: { voucherNo: r.voucherNo, type, category, amount } });
    }
  } catch (e) { error = isMissingTable(e) ? 'ডেটাবেস আপডেট বাকি — Neon-এ একবার neon-update-8.sql চালান' : errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${F(slug)}/vouchers?` + (error ? 'e=' + encodeURIComponent(error) : `ok=${encodeURIComponent(ok)}${id ? `&v=${id}` : ''}`));
}

export async function decideRequest(slug: string, id: string, approve: boolean, fd: FormData) {
  const pm = await permsFor(slug, ['admin', 'accountant']);
  await run(slug, `${F(slug)}/vouchers`, async () => {
    need(pm, 'approve');
    if (approve) return `অনুমোদিত — ভাউচার ${await approveRequest(pm.inst.id, pm.session.uid, id)} তৈরি হয়েছে`;
    const reason = str(fd, 'reason');
    if (reason.length < 3) throw new UserError('ফেরত দেওয়ার কারণ লিখুন');
    await rejectRequest(pm.inst.id, pm.session.uid, id, reason);
    return 'আবেদন ফেরত দেওয়া হয়েছে';
  });
}

/* ================= বাজেট ================= */
export async function saveBudget(slug: string, year: number, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/budget?y=${year}`, async () => {
    if (!(year >= 2000 && year <= 2100)) throw new UserError('বছর সঠিক নয়');
    const rows = (['income', 'expense'] as const).flatMap((type) =>
      parseLines(str(fd, type, 5000)).map((l) => ({ institutionId: inst.id, year, type, category: l.label.slice(0, 60), amount: l.amount })));
    const seen = new Set<string>();
    for (const r of rows) { const k = r.type + r.category; if (seen.has(k)) throw new UserError(`"${r.category}" দুবার লেখা হয়েছে`); seen.add(k); }
    await db.delete(finBudgets).where(and(eq(finBudgets.institutionId, inst.id), eq(finBudgets.year, year)));
    if (rows.length) await db.insert(finBudgets).values(rows);
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'budget', detail: { year, lines: rows.length } });
    return 'বাজেট সেভ হয়েছে';
  });
}

/* ================= বেতন-ভাতা ================= */
export async function saveStaff(slug: string, id: string | null, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/payroll`, async () => {
    const name = str(fd, 'name', 80);
    if (name.length < 2) throw new UserError('নাম দিন');
    const membershipId = str(fd, 'membershipId') || null;
    if (membershipId) {
      const m = await db.query.memberships.findFirst({ where: and(eq(memberships.id, membershipId), eq(memberships.institutionId, inst.id)) });
      if (!m) throw new UserError('লগইন অ্যাকাউন্ট পাওয়া যায়নি');
    }
    const phoneRaw = str(fd, 'phone', 20);
    const joinDate = str(fd, 'joinDate') || null;
    if (joinDate && !isDate(joinDate)) throw new UserError('যোগদানের তারিখ সঠিক নয়');
    const v = {
      name, membershipId, designation: str(fd, 'designation', 60) || null, phone: phoneRaw ? normalizePhone(phoneRaw) : null,
      basic: int(fd, 'basic', { label: 'মূল বেতন' })!, allowances: parseLines(str(fd, 'allowances', 2000)), deductions: parseLines(str(fd, 'deductions', 2000)),
      payAccount: str(fd, 'payAccount', 60) || null, joinDate, active: id ? fd.get('active') === 'on' : true,
    };
    if (salaryOf(v.basic, v.allowances, v.deductions).net < 0) throw new UserError('কর্তন মোট বেতনের চেয়ে বেশি');
    if (id) await db.update(finStaff).set(v).where(and(eq(finStaff.id, id), eq(finStaff.institutionId, inst.id)));
    else await db.insert(finStaff).values({ ...v, institutionId: inst.id });
    await finLog({ institutionId: inst.id, userId: session.uid, action: id ? 'staff-edit' : 'staff-add', detail: { name, basic: v.basic } });
    return 'সেভ হয়েছে';
  });
}

export async function makeSalarySheet(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  const month = str(fd, 'm');
  await run(slug, `${F(slug)}/payroll/sheet?m=${month}`, async () => {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new UserError('মাস বাছুন');
    return `${await generateSalarySheet(inst.id, month, session.uid)} জনের বেতন শিট তৈরি হয়েছে`;
  });
}

export async function updateSalary(slug: string, id: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  const month = str(fd, 'm');
  await run(slug, `${F(slug)}/payroll/sheet?m=${month}`, async () => {
    const [s] = await db.select().from(finSalaries).where(and(eq(finSalaries.id, id), eq(finSalaries.institutionId, inst.id)));
    if (!s) throw new UserError('পাওয়া যায়নি');
    if (s.status === 'paid') throw new UserError('পরিশোধিত বেতন বদলাতে আগে "পরিশোধ বাতিল" করুন');
    const bonus = int(fd, 'bonus', { label: 'বোনাস', required: false }) ?? 0;
    const deductions = parseLines(str(fd, 'deductions', 2000));
    const x = salaryOf(s.basic, s.allowances, deductions, bonus);
    if (x.net < 0) throw new UserError('কর্তন মোট বেতনের চেয়ে বেশি');
    await db.update(finSalaries).set({ bonus, deductions, gross: x.gross, net: x.net }).where(eq(finSalaries.id, s.id));
    await finLog({ institutionId: inst.id, userId: session.uid, action: 'salary-edit', detail: { id, bonus, net: x.net } });
    return 'সেভ হয়েছে';
  });
}

export async function deleteSalaryDraft(slug: string, id: string, month: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/payroll/sheet?m=${month}`, async () => {
    await db.delete(finSalaries).where(and(eq(finSalaries.id, id), eq(finSalaries.institutionId, inst.id), eq(finSalaries.status, 'draft')));
    return 'বাদ দেওয়া হয়েছে';
  });
}

export async function paySalarySheet(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  const month = str(fd, 'm');
  await run(slug, `${F(slug)}/payroll/sheet?m=${month}`, async () => {
    const date = str(fd, 'date') || todayBD();
    if (!isDate(date) || date > todayBD()) throw new UserError('তারিখ সঠিক নয়');
    const n = await paySalaries({ institutionId: inst.id, ids: fd.getAll('id').map(String), method: method(fd), date, userId: session.uid });
    return `${n} জনের বেতন পরিশোধ হয়েছে — আয়-ব্যয়ে ব্যয় হিসেবে লেখা হয়েছে`;
  });
}

export async function unpay(slug: string, id: string, month: string) {
  const { inst, session } = await requireMember(slug, ['admin']);
  await run(slug, `${F(slug)}/payroll/sheet?m=${month}`, async () => { await unpaySalary(inst.id, id, session.uid); return 'পরিশোধ বাতিল হয়েছে'; });
}
