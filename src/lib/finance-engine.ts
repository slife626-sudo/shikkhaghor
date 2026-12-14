/**
 * হিসাব কেন্দ্রের হিসাব — শুধু হিসাব, ডেটাবেস নেই।
 * আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-finance-engine.ts
 */
import type { ConcessionMode, FeeFrequency, SalaryLine } from '@/db/schema-finance';
import { bn, MONTHS } from './format';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** "১,২০০" / "1200" / "" → সংখ্যা বা null */
export function parseTaka(v: unknown): number | null {
  const s = ascii(String(v ?? '')).replace(/[,\s৳]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/* ---------------- তারিখ ---------------- */
const toUTC = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const fromUTC = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromUTC(toUTC(d) + n * 86400000);
export const daysBetween = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/* ---------------- ছাড় ও বৃত্তি ---------------- */
export type Concession = { headId: string | null; mode: ConcessionMode; value: number; fromDate: string; toDate: string | null; reason: string };

export const concessionActive = (c: Concession, on: string) => c.fromDate <= on && (!c.toDate || on <= c.toDate);

/**
 * একটা খাতের টাকা থেকে ছাড়: সব % ছাড় যোগ হয় (সর্বোচ্চ ১০০%), তারপর নির্দিষ্ট টাকার ছাড় বাদ যায়। নিচে ০।
 * applyStudentDiscount হলে শিক্ষার্থীর সাধারণ "বেতনে ছাড় %"-ও যোগ হয়।
 */
export function applyConcessions(o: {
  gross: number; headId: string; on: string; concessions: Concession[]; studentDiscountPct: number; applyStudentDiscount: boolean;
}) {
  const rel = o.concessions.filter((c) => (c.headId == null || c.headId === o.headId) && concessionActive(c, o.on));
  const extra = o.applyStudentDiscount ? Math.max(0, o.studentDiscountPct) : 0;
  const pct = Math.min(100, rel.filter((c) => c.mode === 'pct').reduce((a, c) => a + c.value, 0) + extra);
  const fixed = rel.filter((c) => c.mode === 'fixed').reduce((a, c) => a + c.value, 0);
  const net = Math.max(0, Math.round((o.gross * (100 - pct)) / 100) - fixed);
  const reasons = [...rel.map((c) => c.reason), ...(extra ? [`বেতনে ছাড় ${bn(extra)}%`] : [])];
  return { net, concession: o.gross - net, reasons };
}

/* ---------------- কোন সময়ের ইনভয়েস ---------------- */
export function periodFor(freq: FeeFrequency, year: number, month: number, dueDay: number) {
  const mm = String(month).padStart(2, '0');
  const dd = String(Math.min(Math.max(1, dueDay), daysInMonth(year, month))).padStart(2, '0');
  const dueDate = `${year}-${mm}-${dd}`;
  if (freq === 'monthly') return { period: `${year}-${mm}`, suffix: `${MONTHS[month - 1]} ${bn(year)}`, dueDate };
  if (freq === 'yearly') return { period: `${year}`, suffix: `${bn(year)}`, dueDate };
  return { period: 'once', suffix: '', dueDate };
}

export const invoiceRef = (headId: string, period: string) => `fh:${headId}:${period}`;
export const fineRef = (invoiceId: string) => `fine:${invoiceId}`;

/** শেষ তারিখ + ছাড়ের দিন পেরিয়ে গেছে কিনা */
export const fineApplies = (dueDate: string, graceDays: number, today: string) => today > addDays(dueDate, Math.max(0, graceDays));

/* ---------------- বকেয়ার বয়স ---------------- */
export const AGING = ['current', 'd30', 'd60', 'd90', 'd90p'] as const;
export type AgingBucket = (typeof AGING)[number];
export const AGING_LABEL: Record<AgingBucket, string> = {
  current: 'মেয়াদ পেরোয়নি', d30: '১–৩০ দিন', d60: '৩১–৬০ দিন', d90: '৬১–৯০ দিন', d90p: '৯০ দিনের বেশি',
};
export function agingBucket(dueDate: string, today: string): AgingBucket {
  const late = daysBetween(dueDate, today);
  if (late <= 0) return 'current';
  if (late <= 30) return 'd30';
  if (late <= 60) return 'd60';
  if (late <= 90) return 'd90';
  return 'd90p';
}

/* ---------------- ক্যাশ বুক ---------------- */
export type Movement = { date: string; amount: number; at?: number; kind: string; text: string; ref?: string; href?: string; /** সম্পাদনা / বাতিলের পাতা */ edit?: string };

/** তারিখ (আর একই দিনে সময়) অনুযায়ী সাজিয়ে চলমান ব্যালান্স */
export function runningBalance<M extends Movement>(opening: number, moves: M[]): (M & { balance: number })[] {
  const sorted = [...moves].sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? 0) - (b.at ?? 0));
  let bal = opening;
  return sorted.map((m) => { bal += m.amount; return { ...m, balance: bal }; });
}

/* ---------------- বেতন ---------------- */
export const sumLines = (l: SalaryLine[]) => l.reduce((a, x) => a + x.amount, 0);

export function salaryOf(basic: number, allowances: SalaryLine[], deductions: SalaryLine[], bonus = 0) {
  const gross = basic + sumLines(allowances) + bonus;
  const deduct = sumLines(deductions);
  return { gross, deduct, net: gross - deduct };
}

/** "বাড়িভাড়া ৩০০০\nচিকিৎসা ৫০০" → [{label, amount}] */
export function parseLines(text: string): SalaryLine[] {
  const out: SalaryLine[] = [];
  for (const raw of ascii(text).split(/\r?\n|;/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.*?)[\s:=,]+(\d+(?:\.\d+)?)$/);
    if (!m || !m[1].trim()) throw new Error(`"${line}" — প্রতি লাইনে: নাম টাকা (যেমন বাড়িভাড়া 3000)`);
    const amount = Math.round(Number(m[2]));
    if (amount < 0 || amount > 10_000_000) throw new Error(`"${line}" — টাকা সঠিক নয়`);
    out.push({ label: m[1].trim(), amount });
  }
  return out;
}
export const linesToText = (l: SalaryLine[]) => l.map((x) => `${x.label} ${x.amount}`).join('\n');

/* ---------------- ইনভয়েস কোন খাতের ---------------- */
/** রিপোর্টের জন্য খাতের নাম: হিসাব কেন্দ্রের খাত, পুরোনো বেতন/হোস্টেল, বিলম্ব ফি, নইলে ধরন */
export function sourceOf(ref: string, kind: string, heads: Map<string, string>) {
  if (ref.startsWith('fh:')) {
    const id = ref.split(':')[1];
    return { key: `h:${id}`, label: heads.get(id) ?? 'মুছে ফেলা খাত' };
  }
  if (ref.startsWith('fine:')) return { key: 'fine', label: 'বিলম্ব ফি' };
  if (ref.startsWith('tuition-')) return { key: 'tuition', label: 'মাসিক বেতন' };
  if (ref.startsWith('hostel-')) return { key: 'hostel', label: 'হোস্টেল ফি' };
  const k: Record<string, string> = { tuition: 'বেতন', admission: 'ভর্তি ফি', exam: 'পরীক্ষার ফি', other: 'অন্যান্য ফি' };
  return { key: `k:${kind}`, label: k[kind] ?? 'অন্যান্য ফি' };
}

/** দুটো সংখ্যার শতাংশ (০ ভাগ হলে ০) */
export const pct = (a: number, b: number) => (b ? Math.round((a * 100) / b) : 0);

/* ---------------- কথায় টাকা ---------------- */
const W = ('শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ ' +
  'বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ ' +
  'চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ' +
  'ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি ' +
  'আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টাশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই').split(' ');
export const BN_WORDS_COUNT = W.length;

function words(n: number): string {
  if (n < 100) return W[n];
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(`${words(crore)} কোটি`);
  if (lakh) parts.push(`${W[lakh]} লক্ষ`);
  if (thousand) parts.push(`${W[thousand]} হাজার`);
  if (hundred) parts.push(`${W[hundred]}শত`);
  if (n) parts.push(W[n]);
  return parts.join(' ');
}

/** ১২৫৩৫০ → "এক লক্ষ পঁচিশ হাজার তিনশত পঞ্চাশ টাকা মাত্র" */
export function takaInWords(amount: number) {
  const n = Math.round(Math.abs(amount));
  return `${amount < 0 ? 'ঋণাত্মক ' : ''}${words(n)} টাকা মাত্র`;
}
