import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/db';
import { classes, payments, students, users } from '@/db/schema';
import { incomeStatement, openDues } from '@/lib/finance';
import { AGING, agingBucket, AGING_LABEL } from '@/lib/finance-engine';
import { todayBD } from '@/lib/format';
import { memberOrNull } from '@/lib/tenant';

const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][], name: string) =>
  new Response('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'private, no-store',
    },
  });
const isDate = (s: string | null): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));

/** ?type=dues | income | collections — হিসাব কেন্দ্রের CSV */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await memberOrNull(slug, ['admin', 'accountant']);
  if (!ctx) return new Response('অনুমতি নেই', { status: 403 });
  const q = new URL(req.url).searchParams;
  const today = todayBD();
  const to = isDate(q.get('to')) ? q.get('to')! : today;
  const from = isDate(q.get('from')) ? q.get('from')! : `${to.slice(0, 7)}-01`;
  const id = ctx.inst.id;

  if (q.get('type') === 'dues') {
    const rows = await openDues(id);
    type D = { name: string; code: string; cls: string; sec: string; roll: number; guardian: string; phone: string; due: number; overdue: number; oldest: string; classId: string };
    const by = new Map<string, D>();
    for (const r of rows) {
      const due = r.inv.amount - r.inv.paid;
      const d = by.get(r.sid) ?? { name: r.name, code: r.code, cls: r.cls, sec: r.sec, roll: r.roll, guardian: r.guardian, phone: r.phone, due: 0, overdue: 0, oldest: r.inv.dueDate, classId: r.classId };
      d.due += due; if (r.inv.dueDate < today) d.overdue += due; if (r.inv.dueDate < d.oldest) d.oldest = r.inv.dueDate;
      by.set(r.sid, d);
    }
    const minAge = AGING.indexOf((q.get('b') ?? 'current') as (typeof AGING)[number]);
    const min = Number(q.get('min') ?? 0) || 0;
    const list = [...by.values()].filter((d) => (!q.get('c') || d.classId === q.get('c')) && d.due >= min && AGING.indexOf(agingBucket(d.oldest, today)) >= Math.max(0, minAge))
      .sort((a, b) => b.due - a.due);
    return csv([
      ['নাম', 'আইডি', 'শ্রেণি', 'শাখা', 'রোল', 'অভিভাবক', 'মোবাইল', 'মোট বকেয়া', 'মেয়াদোত্তীর্ণ', 'সবচেয়ে পুরোনো', 'কত দিন', 'বার্তা'],
      ...list.map((d) => [d.name, d.code, d.cls, d.sec, d.roll, d.guardian, d.phone, d.due, d.overdue, d.oldest, AGING_LABEL[agingBucket(d.oldest, today)],
        `সম্মানিত অভিভাবক, ${d.name}-এর ${d.due} টাকা বকেয়া আছে। অনুগ্রহ করে দ্রুত পরিশোধ করুন। — ${ctx.inst.name}`]),
    ], `বকেয়া-${today}.csv`);
  }

  if (q.get('type') === 'collections') {
    const rows = await db.select({ p: payments, name: students.name, code: students.code, cls: classes.name, who: users.name })
      .from(payments).innerJoin(students, eq(students.id, payments.studentId)).innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(users, eq(users.id, payments.receivedBy))
      .where(and(eq(payments.institutionId, id), gte(payments.paidOn, from), lte(payments.paidOn, to)))
      .orderBy(asc(payments.paidOn), asc(payments.createdAt));
    return csv([
      ['তারিখ', 'রসিদ নং', 'শিক্ষার্থী', 'আইডি', 'শ্রেণি', 'টাকা', 'মাধ্যম', 'TrxID', 'আদায়কারী', 'নোট'],
      ...rows.map(({ p, name, code, cls, who }) => [p.paidOn, p.receiptNo, name, code, cls, p.amount, p.method, p.trxId ?? '', who ?? '', p.note ?? '']),
    ], `আদায়-${from}-${to}.csv`);
  }

  const st = await incomeStatement(id, from, to);
  const t = st.totals;
  return csv([
    [`আয়-ব্যয় বিবরণী ${from} থেকে ${to}`, ''],
    ['আয়', ''],
    ...st.feeBySource.map((x) => [`ফি: ${x.label}`, x.amount]),
    ...st.otherIncome.map((x) => [`অন্যান্য আয়: ${x.label}`, x.amount]),
    ...st.donationsByFund.map((x) => [`দান: ${x.label}`, x.amount]),
    ['মোট আয়', t.income],
    ['ব্যয়', ''],
    ...st.expenses.map((x) => [x.label, x.amount]),
    ['মোট ব্যয়', t.expense],
    [t.net >= 0 ? 'উদ্বৃত্ত' : 'ঘাটতি', Math.abs(t.net)],
  ], `আয়-ব্যয়-${from}-${to}.csv`);
}
