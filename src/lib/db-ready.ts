import 'server-only';
import { sql } from 'drizzle-orm';
import { cache } from 'react';
import { db } from '@/db';

/**
 * নতুন ফিচারের টেবিলগুলো ডেটাবেসে আছে কিনা (SQL আপডেট চালানো হয়েছে কিনা)।
 * না থাকলে পাতা ক্র্যাশ না করে কোন ফাইল চালাতে হবে সেটা দেখায়।
 */
export const missingTables = cache(async (names: string[]) => {
  const list = sql.join(names.map((n) => sql`${'public.' + n}`), sql`, `);
  const res = await db.execute(sql`select t.name from unnest(array[${list}]::text[]) as t(name) where to_regclass(t.name) is null`);
  const rows = (res as unknown as { rows?: { name: string }[] }).rows ?? (res as unknown as { name: string }[]);
  return rows.map((r) => r.name.replace(/^public\./, ''));
});

/** টেবিল না থাকার ভুল (Postgres 42P01) */
export function isMissingTable(e: unknown) {
  const x = e as { code?: string; message?: string; cause?: { code?: string } };
  return x?.code === '42P01' || x?.cause?.code === '42P01' || /relation .* does not exist/i.test(x?.message ?? '');
}

export const RESULT_TABLES = ['result_settings', 'result_subject_rules', 'result_optional_choices', 'result_entries', 'result_submissions', 'result_records', 'result_audit', 'result_reviews', 'result_combos'];
export const FINANCE_TABLES = ['fin_heads', 'fin_head_amounts', 'fin_concessions', 'fin_invoice_meta', 'fin_adjustments', 'fin_voids', 'fin_accounts', 'fin_transfers', 'fin_closings', 'fin_vouchers', 'fin_budgets', 'fin_staff', 'fin_salaries', 'fin_audit'];
export const STAFF_ATT_TABLES = ['sa_sites', 'sa_shifts', 'sa_members', 'sa_logs', 'sa_leaves', 'sa_holidays'];
export const CERT_TABLES = ['certificates'];
export const ROUTINE_TABLES = ['class_routine'];
export const EXAM_PLAN_TABLES = ['exam_schedule', 'exam_seatplans'];
export const GATEWAY_TABLES = ['gateway_payments'];
export const FEEDBACK_TABLES = ['feedback'];
export const QUESTION_TABLES = ['qb_questions', 'qp_papers', 'qp_items'];
export const YEAR_TABLES = ['student_years', 'year_closings'];
export const FIN8_TABLES = ['fin_voucher_items', 'fin_voucher_requests', 'fin_parties', 'fin_bills', 'fin_bill_payments'];

/** নতুন টেবিল না থাকলে (SQL আপডেট বাকি) ফাঁকা তালিকা — অন্য ভুল হলে আগের মতোই ধরা পড়ে */
export async function orEmpty<T>(p: PromiseLike<T[]>): Promise<T[]> {
  try { return await p; } catch (e) { if (isMissingTable(e)) return []; throw e; }
}
