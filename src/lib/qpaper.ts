/**
 * প্রশ্নব্যাংক ও প্রশ্নপত্র — প্রশ্নের ধরন, যাচাই, নম্বরের হিসাব, MCQ সেট (ক/খ/গ/ঘ) ও উত্তরমালা।
 * ডেটাবেস ছাড়া — scripts/test-qpaper.ts এ পরীক্ষা করা যায়।
 */

export type QKind = 'mcq' | 'creative' | 'short' | 'broad' | 'fill' | 'tf';
export const KINDS: { key: QKind; label: string; marks: number }[] = [
  { key: 'creative', label: 'সৃজনশীল', marks: 10 },
  { key: 'mcq', label: 'বহুনির্বাচনী (MCQ)', marks: 1 },
  { key: 'short', label: 'সংক্ষিপ্ত প্রশ্ন', marks: 2 },
  { key: 'broad', label: 'রচনামূলক', marks: 10 },
  { key: 'fill', label: 'শূন্যস্থান পূরণ', marks: 1 },
  { key: 'tf', label: 'সত্য / মিথ্যা', marks: 1 },
];
export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.key, k.label])) as Record<QKind, string>;
export const isKind = (v: unknown): v is QKind => KINDS.some((k) => k.key === v);

export type McqBody = { q: string; opts: string[]; ans: number };
export type CreativeBody = { stem: string; parts: { t: string; m: number }[] };
export type TextBody = { q: string; ans?: string };
export type QBody = McqBody | CreativeBody | TextBody;

/** প্রশ্নপত্রের বিভাগ — answer থাকলে "যেকোনো N টির উত্তর দাও" */
export type QSection = { id: string; kind: QKind; title: string; note?: string; answer?: number };

export const BN_LETTERS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'];
export const SET_NAMES = ['ক', 'খ', 'গ', 'ঘ'];
export const PART_MARKS = [1, 2, 3, 4];

const BN = '০১২৩৪৫৬৭৮৯';
export const bnNum = (n: number | string) => String(n).replace(/\d/g, (d) => BN[+d]);
const enNum = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
export function num(v: unknown, d = 0) {
  const t = enNum(String(v ?? '').trim());
  if (!t) return d;
  const n = Number(t);
  return Number.isFinite(n) ? n : d;
}
const clean = (v: unknown, max = 4000) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

/** ফর্ম থেকে প্রশ্ন — ঠিক না থাকলে বাংলায় কারণসহ ত্রুটি */
export function parseQuestion(kind: QKind, get: (k: string) => unknown): { body: QBody; marks: number } | { error: string } {
  if (kind === 'mcq') {
    const q = clean(get('q'));
    const opts = [0, 1, 2, 3].map((i) => clean(get(`o${i}`), 600));
    const ans = num(get('ans'), -1);
    if (!q) return { error: 'প্রশ্ন লিখুন' };
    if (opts.some((o) => !o)) return { error: 'চারটি উত্তরের ঘরই পূরণ করুন' };
    if (new Set(opts).size < 4) return { error: 'দুটি উত্তর একই হয়েছে' };
    if (ans < 0 || ans > 3) return { error: 'সঠিক উত্তর বাছাই করুন' };
    return { body: { q, opts, ans }, marks: Math.max(0.5, num(get('marks'), 1)) };
  }
  if (kind === 'creative') {
    const stem = clean(get('stem'));
    const parts = [0, 1, 2, 3].map((i) => ({ t: clean(get(`p${i}`), 1000), m: num(get(`m${i}`), PART_MARKS[i]) }));
    if (!stem) return { error: 'উদ্দীপক লিখুন' };
    if (parts.some((p) => !p.t)) return { error: 'ক, খ, গ, ঘ — চারটি প্রশ্নই লিখুন' };
    if (parts.some((p) => p.m <= 0 || p.m > 50)) return { error: 'অংশের নম্বর সঠিক নয়' };
    return { body: { stem, parts }, marks: parts.reduce((a, p) => a + p.m, 0) };
  }
  const q = clean(get('q'));
  if (!q) return { error: 'প্রশ্ন লিখুন' };
  const ans = clean(get('ansText'), 1000);
  const marks = num(get('marks'), KINDS.find((k) => k.key === kind)!.marks);
  if (marks <= 0 || marks > 100) return { error: 'নম্বর সঠিক নয়' };
  return { body: ans ? { q, ans } : { q }, marks };
}

/** তালিকায় দেখানোর ছোট লেখা */
export function preview(kind: QKind, b: QBody, n = 110) {
  const t = kind === 'creative' ? (b as CreativeBody).stem : (b as McqBody | TextBody).q;
  const one = t.replace(/\s+/g, ' ');
  return one.length > n ? one.slice(0, n) + '…' : one;
}

/** বিভাগের নম্বর: "যেকোনো N টি" হলে সবচেয়ে বেশি নম্বরের N টি ধরে, নইলে সবগুলোর যোগ */
export function sectionMarks(sec: QSection, marks: number[]) {
  const sorted = [...marks].sort((a, b) => b - a);
  const take = sec.answer && sec.answer > 0 ? sorted.slice(0, sec.answer) : sorted;
  return take.reduce((a, m) => a + m, 0);
}

export function paperTotal(sections: QSection[], items: { sectionId: string; marks: number }[]) {
  return sections.reduce((a, s) => a + sectionMarks(s, items.filter((i) => i.sectionId === s.id).map((i) => i.marks)), 0);
}

/** নতুন প্রশ্নপত্রের ডিফল্ট বিভাগ — সৃজনশীল আর বহুনির্বাচনী */
export function defaultSections(): QSection[] {
  return [
    { id: 'cq', kind: 'creative', title: 'ক-বিভাগ: সৃজনশীল প্রশ্ন', note: 'যেকোনো প্রশ্নের উত্তর দাও' },
    { id: 'mcq', kind: 'mcq', title: 'খ-বিভাগ: বহুনির্বাচনী প্রশ্ন', note: 'সঠিক উত্তরটি বেছে নাও' },
  ];
}

/* ---------- MCQ সেট ---------- */

/** ছোট নির্ধারিত (seeded) এলোমেলো-সংখ্যা — একই বীজে প্রতিবার একই সেট */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function shuffle<T>(arr: T[], r: () => number) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type McqItem = { id: string; body: McqBody };
export type SetQuestion = { id: string; q: string; opts: string[]; ans: number };

/**
 * সেট নং setNo (০ = সেট ক, যেমন লেখা তেমন)। অন্য সেটে প্রশ্নের ক্রম আর (shuffleOpts হলে) উত্তরের ক্রম বদলায়।
 * বিকল্প উল্টালে সঠিক উত্তরের অবস্থানও সাথে সাথে বদলায়।
 */
export function mcqSet(items: McqItem[], seed: number, setNo: number, shuffleOpts: boolean): SetQuestion[] {
  if (setNo === 0) return items.map((i) => ({ id: i.id, ...i.body }));
  const r = rng(seed * 31 + setNo * 7919);
  return shuffle(items, r).map((i) => {
    if (!shuffleOpts || /উপরের|সবগুলো|কোনোটিই|all of|none of|ক ও খ|i ও ii/i.test(i.body.opts.join(' '))) {
      // "উপরের সবগুলো" ধরনের উত্তর থাকলে বিকল্পের ক্রম বদলানো যায় না
      return { id: i.id, ...i.body };
    }
    const order = shuffle([0, 1, 2, 3], r);
    return { id: i.id, q: i.body.q, opts: order.map((k) => i.body.opts[k]), ans: order.indexOf(i.body.ans) };
  });
}

/** উত্তরমালা: প্রশ্ন নং → সঠিক বিকল্পের অক্ষর */
export const answerKey = (qs: SetQuestion[]) => qs.map((q, i) => ({ no: i + 1, letter: BN_LETTERS[q.ans] }));
