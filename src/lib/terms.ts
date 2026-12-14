/** প্রতিষ্ঠানের ধরন অনুযায়ী শব্দ বদলায় — স্কুলে "শ্রেণি", কোচিংয়ে "ব্যাচ" */
export const TERMS = {
  school: { label: 'স্কুল', head: 'প্রধান শিক্ষক', program: 'শ্রেণি' },
  college: { label: 'কলেজ', head: 'অধ্যক্ষ', program: 'শ্রেণি' },
  alia: { label: 'আলিয়া মাদ্রাসা', head: 'অধ্যক্ষ', program: 'শ্রেণি' },
  qawmi: { label: 'কওমি মাদ্রাসা', head: 'মুহতামিম', program: 'জামাত' },
  coaching: { label: 'কোচিং সেন্টার', head: 'পরিচালক', program: 'ব্যাচ' },
} as const;

export type InstitutionType = keyof typeof TERMS;
/**
 * প্রতিষ্ঠানের ধরন অনুযায়ী শব্দ। site দিলে সেটিংসে লেখা পদবি (যেমন "পরিচালক") ধরনের ডিফল্ট পদবির জায়গা নেয় —
 * ওয়েবসাইট, মার্কশিট, রসিদ, প্রবেশপত্র সব জায়গায় একসাথে বদলায়।
 */
export function term(t: string, site?: { headTitle?: string } | null) {
  const base = TERMS[(t in TERMS ? t : 'school') as InstitutionType];
  const h = site?.headTitle?.trim();
  return h ? { ...base, head: h } : base;
}

export const PAYMENT_METHODS = ['ক্যাশ', 'বিকাশ', 'নগদ', 'রকেট', 'ব্যাংক'] as const;
