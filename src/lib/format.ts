const BN = '০১২৩৪৫৬৭৮৯';
export const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

/** ইংরেজি অঙ্ককে বাংলা অঙ্কে */
export const bn = (x: string | number | null | undefined) => String(x ?? '').replace(/\d/g, (d) => BN[+d]);

/** ৳ ১,২৫,০০০ — ভারতীয়/বাংলাদেশি গ্রুপিং */
export const taka = (n: number) => '৳ ' + bn(Math.round(n).toLocaleString('en-IN'));

/** '2026-12-12' → '১২ ডিসেম্বর ২০২৬' */
export function bnDate(d: string | Date | null | undefined) {
  if (!d) return '';
  const s = typeof d === 'string' ? d : isoDate(d);
  const [y, m, day] = s.slice(0, 10).split('-');
  return `${bn(+day)} ${MONTHS[+m - 1]} ${bn(y)}`;
}

/** বাংলাদেশ সময় অনুযায়ী আজকের তারিখ (সার্ভার UTC-তে চললেও) */
export function todayBD() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
}

export function isoDate(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(d);
}

/** 01712345678 / +8801712345678 / ০১৭... → 01712345678 */
export function normalizePhone(p: string) {
  const ascii = p.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[^\d]/g, '');
  return ascii.startsWith('880') ? ascii.slice(2) : ascii;
}
