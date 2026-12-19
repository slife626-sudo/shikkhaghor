/**
 * সনদপত্র — ধরন, ডিফল্ট লেখা (কনফিগারেশনে বদলানো যায়), {ঘর} বসানো, ক্রমিক নম্বর।
 * ডেটাবেস ছাড়া — scripts/test-certificate.ts
 */

export type CertKind = 'testimonial' | 'transfer' | 'attestation' | 'character' | 'result';

export const CERT_KINDS: { key: CertKind; title: string; prefix: string }[] = [
  { key: 'testimonial', title: 'প্রশংসাপত্র', prefix: 'PC' },
  { key: 'transfer', title: 'ছাড়পত্র', prefix: 'TC' },
  { key: 'attestation', title: 'প্রত্যয়নপত্র', prefix: 'AC' },
  { key: 'character', title: 'চারিত্রিক সনদপত্র', prefix: 'CC' },
  { key: 'result', title: 'ফলাফল সনদ', prefix: 'RC' },
];

/** যে ধরনে পরীক্ষার ফল বসে (পরীক্ষা বাছাইয়ের ঘর দেখায়) */
export const usesResult = (k: CertKind) => k === 'result' || k === 'testimonial';
export const isCertKind = (v: unknown): v is CertKind => CERT_KINDS.some((k) => k.key === v);
export const certTitle = (k: string) => CERT_KINDS.find((x) => x.key === k)?.title ?? 'সনদপত্র';

/** লেখায় যে ঘরগুলো বসানো যায় */
export const CERT_FIELDS: { key: string; label: string }[] = [
  { key: 'name', label: 'শিক্ষার্থীর নাম' }, { key: 'father', label: 'পিতার নাম' }, { key: 'mother', label: 'মাতার নাম' },
  { key: 'child', label: 'পুত্র / কন্যা' }, { key: 'address', label: 'ঠিকানা' }, { key: 'class', label: 'শ্রেণি' },
  { key: 'section', label: 'শাখা' }, { key: 'roll', label: 'রোল' }, { key: 'id', label: 'শিক্ষার্থী আইডি' },
  { key: 'dob', label: 'জন্ম তারিখ' }, { key: 'admitted', label: 'ভর্তির তারিখ' }, { key: 'session', label: 'শিক্ষাবর্ষ' },
  { key: 'exam', label: 'পরীক্ষার নাম' }, { key: 'result', label: 'ফলাফল (যেমন GPA ৫.০০ (A+))' },
  { key: 'gpa', label: 'GPA' }, { key: 'grade', label: 'গ্রেড' }, { key: 'marks', label: 'প্রাপ্ত / মোট নম্বর' }, { key: 'merit', label: 'শ্রেণিতে মেধাক্রম (যেমন ১ম)' }, { key: 'reason', label: 'কারণ (ছাড়পত্রে)' },
  { key: 'inst', label: 'প্রতিষ্ঠানের নাম' },
];

export const DEFAULT_TEMPLATES: Record<CertKind, string> = {
  testimonial:
    'এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা: {father}, মাতা: {mother}, ঠিকানা: {address} — {inst}-এর {class} শ্রেণির একজন নিয়মিত শিক্ষার্থী ছিল। তার রোল নং {roll}, শিক্ষার্থী আইডি {id}, জন্ম তারিখ {dob}।\n\n' +
    'সে {session} শিক্ষাবর্ষে {exam} পরীক্ষায় অংশগ্রহণ করে {result} অর্জন করেছে।\n\n' +
    'আমার জানামতে সে রাষ্ট্র বা সমাজবিরোধী কোনো কাজে জড়িত ছিল না। তার স্বভাব-চরিত্র ভালো। আমি তার সর্বাঙ্গীণ উন্নতি ও উজ্জ্বল ভবিষ্যৎ কামনা করি।',
  transfer:
    'এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা: {father}, মাতা: {mother}, ঠিকানা: {address} — {admitted} তারিখে {inst}-এ ভর্তি হয়ে {class} শ্রেণি ({section} শাখা, রোল {roll}) পর্যন্ত অধ্যয়ন করেছে। তার শিক্ষার্থী আইডি {id}, জন্ম তারিখ {dob}।\n\n' +
    '{reason} কারণে অভিভাবকের আবেদনের প্রেক্ষিতে তাকে এই ছাড়পত্র দেওয়া হলো। প্রতিষ্ঠানের কাছে তার কোনো পাওনা নেই।\n\n' +
    'আমি তার সর্বাঙ্গীণ উন্নতি কামনা করি।',
  attestation:
    'এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা: {father}, মাতা: {mother}, ঠিকানা: {address} — বর্তমানে {inst}-এর {class} শ্রেণিতে ({section} শাখা) নিয়মিত অধ্যয়নরত। তার রোল নং {roll}, শিক্ষার্থী আইডি {id}, শিক্ষাবর্ষ {session}, জন্ম তারিখ {dob}।\n\n' +
    'আমার জানামতে সে রাষ্ট্র বা সমাজবিরোধী কোনো কাজে জড়িত নয়। আমি তার সর্বাঙ্গীণ উন্নতি কামনা করি।',
  character:
    'এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা: {father}, মাতা: {mother}, ঠিকানা: {address} — {inst}-এর {class} শ্রেণির শিক্ষার্থী (রোল {roll}, আইডি {id})।\n\n' +
    'আমি তাকে ব্যক্তিগতভাবে চিনি। তার স্বভাব-চরিত্র ভালো, আচরণ ভদ্র ও নম্র। আমার জানামতে সে রাষ্ট্র বা সমাজবিরোধী কোনো কাজে জড়িত নয়।\n\n' +
    'আমি তার সর্বাঙ্গীণ উন্নতি কামনা করি।',
  result:
    'এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা: {father}, মাতা: {mother} — {inst}-এর {class} শ্রেণির ({section} শাখা) একজন নিয়মিত শিক্ষার্থী। তার রোল নং {roll}, শিক্ষার্থী আইডি {id}।\n\n' +
    'সে {session} শিক্ষাবর্ষের {exam}-এ অংশগ্রহণ করে মোট {marks} নম্বর পেয়ে GPA {gpa} (গ্রেড {grade}) অর্জন করেছে এবং শ্রেণিতে {merit} স্থান অধিকার করেছে।\n\n' +
    'আমি তার সর্বাঙ্গীণ উন্নতি ও উজ্জ্বল ভবিষ্যৎ কামনা করি।',
};

/** ১ম, ২য়, ৩য়, ৪র্থ, ৫ম, ৬ষ্ঠ … ১০ম, ১১তম */
export function bnOrdinal(n: number) {
  const d = String(n).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[+x]);
  const suf: Record<number, string> = { 1: 'ম', 2: 'য়', 3: 'য়', 4: 'র্থ', 5: 'ম', 6: 'ষ্ঠ', 7: 'ম', 8: 'ম', 9: 'ম', 10: 'ম' };
  return d + (suf[n] ?? 'তম');
}

/** {name} ধরনের ঘর বসানো; ফাঁকা ঘর থাকলে "………" (পূরণ করতে চোখে পড়ে) */
export function renderTemplate(t: string, vars: Record<string, string | undefined>) {
  return t.replace(/\{([a-z]+)\}/g, (m, k: string) => {
    if (!CERT_FIELDS.some((f) => f.key === k)) return m;
    const v = (vars[k] ?? '').trim();
    return v || '………';
  });
}

/** লেখায় যে ঘর ফাঁকা থেকে গেল (দেখে ঠিক করার জন্য) */
export const blanks = (body: string) => (body.match(/………/g) ?? []).length;

/** ক্রমিক নম্বর: TC-2026-0007 */
export function serialOf(kind: CertKind, year: number, seq: number) {
  const p = CERT_KINDS.find((k) => k.key === kind)!.prefix;
  return `${p}-${year}-${String(seq).padStart(4, '0')}`;
}

/** যাচাইয়ের কোড — সহজে পড়া যায় (0/O, 1/I বাদ), ১০ অক্ষর */
export function verifyCode(rand: (n: number) => number = (n) => Math.floor(Math.random() * n)) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => A[rand(A.length)]).join('');
}
