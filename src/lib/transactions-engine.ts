/**
 * "সব লেনদেন"-এর ছাঁকনি, যোগফল আর CSV — ডেটাবেস নেই। পরীক্ষা: npx tsx scripts/test-fin-extra.ts
 */
export type TxKind = 'fee' | 'income' | 'expense' | 'bill' | 'donation' | 'transfer';
export const TX_KIND: Record<TxKind, string> = { fee: 'ফি আদায়', income: 'অন্যান্য আয়', expense: 'ব্যয়', bill: 'বিলের আদায়', donation: 'দান', transfer: 'স্থানান্তর' };
export type Tx = {
  date: string; at: number; kind: TxKind; title: string; party: string; ref: string; category: string; method: string;
  inAmt: number; outAmt: number; moved?: number; by: string; note: string; href?: string; edit?: string;
};
export type TxFilter = { from: string; to: string; kind: TxKind | 'in' | 'out' | ''; method: string; q: string };

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** ঠিকানার ?from=&to=&k=&m=&q= থেকে — না থাকলে চলতি মাস */
export function parseFilter(sp: Record<string, string | undefined>, today: string): TxFilter {
  let from = isDate(sp.from) ? sp.from : today.slice(0, 8) + '01';
  let to = isDate(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  const k = sp.k ?? '';
  const kind = (k in TX_KIND || k === 'in' || k === 'out' ? k : '') as TxFilter['kind'];
  return { from, to, kind, method: (sp.m ?? '').slice(0, 20), q: (sp.q ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) };
}

export function filterTx(rows: Tx[], f: TxFilter) {
  const q = f.q.toLowerCase();
  return rows.filter((r) => {
    if (f.kind === 'in' && !r.inAmt) return false;
    if (f.kind === 'out' && !r.outAmt) return false;
    if (f.kind && f.kind !== 'in' && f.kind !== 'out' && r.kind !== f.kind) return false;
    if (f.method && r.method !== f.method) return false;
    if (q && ![r.party, r.ref, r.category, r.note, r.title, r.by].some((x) => x.toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}

export function txTotals(rows: Tx[]) {
  const inAmt = rows.reduce((a, r) => a + r.inAmt, 0), outAmt = rows.reduce((a, r) => a + r.outAmt, 0);
  const byKind = {} as Record<TxKind, number>;
  for (const r of rows) byKind[r.kind] = (byKind[r.kind] ?? 0) + (r.inAmt || r.outAmt || r.moved || 0);
  return { inAmt, outAmt, net: inAmt - outAmt, count: rows.length, byKind };
}

export const TX_CSV_HEAD = ['তারিখ', 'ধরন', 'নাম / বিবরণ', 'রসিদ / ভাউচার', 'খাত', 'মাধ্যম', 'জমা', 'খরচ', 'স্থানান্তর', 'লিখেছেন', 'নোট'];
export const txCsvRow = (r: Tx) => [r.date, TX_KIND[r.kind], r.party, r.ref, r.category, r.method, r.inAmt || '', r.outAmt || '', r.moved || '', r.by, r.note];
