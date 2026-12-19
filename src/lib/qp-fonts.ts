import { Noto_Naskh_Arabic, Noto_Serif_Bengali } from 'next/font/google';

/** প্রশ্নপত্রের ফন্ট — বাংলা (স্পষ্ট সংখ্যা) আর আরবি (নাসখ)। বাংলা ফন্টে যে অক্ষর নেই (আরবি) সেটা আরবি ফন্ট থেকে আসে। */
export const qpBn = Noto_Serif_Bengali({ subsets: ['bengali', 'latin'], weight: ['400', '600', '700', '800'], variable: '--qp-bn', display: 'swap' });
export const qpAr = Noto_Naskh_Arabic({ subsets: ['arabic'], weight: ['400', '600', '700'], variable: '--qp-ar', display: 'swap' });
export const qpFontClass = `${qpBn.variable} ${qpAr.variable} qp-font`;
