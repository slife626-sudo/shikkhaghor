/**
 * পাবলিক ওয়েবসাইটের সহায়ক — রং, লেখা থেকে তালিকা, ধরনভিত্তিক নমুনা ও লিংক।
 * ডেটাবেস নেই, তাই আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-site.ts
 */
import type { SiteSettings } from '@/db/schema';

/** #rrggbb রংকে কালো (to=0) বা সাদা (to=255)-র দিকে t অনুপাতে মেশানো */
export function mixHex(hex: string, to: 0 | 255, t: number) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255]
    .map((v) => Math.round(v + (to - v) * t).toString(16).padStart(2, '0')).join('');
}

/** থিমের তিনটে রং: মূল, গাঢ় (হিরো ও ব্যান্ড), হালকা (পটভূমি) */
export function palette(color?: string) {
  const acc = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#0f6b4f';
  return { acc, dark: mixHex(acc, 0, 0.45), soft: mixHex(acc, 255, 0.88) };
}

const BN = '০১২৩৪৫৬৭৮৯';
export const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

/** চলমান শিরোনামের লেখা: নোটিশ আর/অথবা নিজের লাইন ("লেখা | লিংক") — সর্বোচ্চ ১২টি */
export function tickerItems(s: { tickerOn?: boolean; tickerSource?: string; tickerLines?: string }, notices: { title: string }[], noticesHref: string) {
  if (s.tickerOn === false) return [];
  const src = s.tickerSource === 'custom' || s.tickerSource === 'both' ? s.tickerSource : 'notices';
  const custom = (s.tickerLines ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [text, link] = l.split('|').map((x) => x.trim());
    const href = link && (/^\/(?!\/)/.test(link) || /^https?:\/\//i.test(link)) ? link : '';
    return { text: text.slice(0, 160), href };
  }).filter((x) => x.text);
  const fromNotices = notices.slice(0, 6).map((n) => ({ text: n.title, href: noticesHref }));
  return (src === 'custom' ? custom : src === 'both' ? [...custom, ...fromNotices] : fromNotices).slice(0, 12);
}
/** গতি: লেখা যত বেশি, তত বেশি সময় — যাতে পড়া যায় */
export function tickerSeconds(items: { text: string }[], speed?: string) {
  // লেখা পুরো পট্টি পার হয় (ডান কিনারা → বাঁ কিনারা), তাই পট্টির প্রস্থের জন্য বাড়তি সময়
  const chars = items.reduce((a, x) => a + x.text.length, 0) + items.length * 10;
  const k = speed === 'slow' ? 0.32 : speed === 'fast' ? 0.15 : 0.22;
  const base = speed === 'slow' ? 16 : speed === 'fast' ? 8 : 12;
  return Math.max(15, Math.round(base + chars * k));
}

/** "শিরোনাম | বর্ণনা" লাইন → [শিরোনাম, বর্ণনা, …]; ফাঁকা লাইন বাদ */
export function splitLines(text: string, parts: number, max = 12) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, max)
    .map((l) => { const p = l.split('|').map((x) => x.trim()); while (p.length < parts) p.push(''); return p.slice(0, parts); });
}

/** "২০২৬ ৯৮" বা "2026 | 98%" → {year, pct} */
export function parseYearly(text: string) {
  const out: { year: number; pct: number }[] = [];
  for (const raw of ascii(text).split(/\r?\n/)) {
    const m = raw.trim().match(/^(\d{4})\D+(\d{1,3}(?:\.\d+)?)\s*%?$/);
    if (!m) { if (raw.trim()) throw new Error(`"${raw.trim()}" — প্রতি লাইনে: সাল পাসের হার (যেমন 2026 98)`); continue; }
    const year = +m[1], pct = +m[2];
    if (year < 1950 || year > 2100 || pct < 0 || pct > 100) throw new Error(`"${raw.trim()}" — সাল বা হার সঠিক নয়`);
    out.push({ year, pct });
  }
  return out.sort((a, b) => a.year - b.year).slice(-8);
}

/** "2026-12-16 | বিজয় দিবস" বা "১৬/১২/২০২৬ | …" → {date, title} */
export function parseEvents(text: string) {
  return splitLines(text, 2, 12).map(([d, title]) => {
    const s = ascii(d);
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    let iso = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
    if (!iso) { m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    if (!iso || Number.isNaN(Date.parse(iso)) || !title) throw new Error(`"${d} | ${title}" — প্রতি লাইনে: তারিখ | অনুষ্ঠান (যেমন 2026-12-16 | বিজয় দিবস)`);
    return { date: iso, title: title.slice(0, 120) };
  });
}

/** Google Maps-এর embed লিংক — পুরো <iframe> পেস্ট করলেও src বের করে নেয় */
export function mapSrc(v: string) {
  const s = (v.match(/src="([^"]+)"/)?.[1] ?? v).trim().replace(/&amp;/g, '&');
  return /^https:\/\/www\.google\.com\/maps\/embed\?/.test(s) ? s : '';
}

/** নিরাপদ বাইরের লিংক (শুধু https) */
export const httpsUrl = (v: string) => (/^https:\/\/[^\s"'<>]+$/.test(v.trim()) ? v.trim() : '');

/** প্রতিষ্ঠানের ধরন অনুযায়ী অ্যাডমিন ফর্মে বসানো নমুনা লেখা (সাইটে কিছু দেখায় না যতক্ষণ না সেভ হয়) */
export function suggestions(type: string): Required<Pick<SiteSettings, 'values' | 'programs' | 'features'>> {
  const values = [
    { title: 'লক্ষ্য', text: 'আদর্শ ও দক্ষ নাগরিক গড়া' },
    { title: 'পদ্ধতি', text: 'যত্নশীল পাঠদান ও নিয়মিত মূল্যায়ন' },
    { title: 'মূল্যবোধ', text: 'সততা, শৃঙ্খলা ও সহমর্মিতা' },
  ];
  const programs: Record<string, SiteSettings['programs']> = {
    alia: [
      { name: 'ইবতেদায়ি', level: '১ম–৫ম শ্রেণি', text: 'বাংলা, গণিত, ইংরেজির সাথে কুরআন তিলাওয়াত ও দোয়া-মাসআলা।' },
      { name: 'দাখিল', level: '৬ষ্ঠ–১০ম শ্রেণি', text: 'বিজ্ঞান ও সাধারণ শাখা, নিয়মিত মডেল টেস্ট।' },
      { name: 'আলিম', level: 'একাদশ–দ্বাদশ', text: 'উচ্চ মাধ্যমিক সমমান, বিশ্ববিদ্যালয় ভর্তির প্রস্তুতি।' },
    ],
    qawmi: [
      { name: 'নূরানী', level: 'প্রাথমিক', text: 'সহীহ কুরআন তিলাওয়াত ও প্রাথমিক দ্বীনি শিক্ষা।' },
      { name: 'হিফজুল কুরআন', level: 'আবাসিক', text: 'অভিজ্ঞ হাফেজ শিক্ষকের তত্ত্বাবধানে সবক-সাবকি।' },
      { name: 'কিতাব বিভাগ', level: 'মাধ্যমিক–উচ্চতর', text: 'আরবি ভাষা, ফিকহ, হাদিস ও তাফসির।' },
    ],
    school: [
      { name: 'প্রাথমিক', level: '১ম–৫ম শ্রেণি', text: 'খেলার ছলে শক্ত ভিত্তি গড়া।' },
      { name: 'নিম্ন মাধ্যমিক', level: '৬ষ্ঠ–৮ম শ্রেণি', text: 'নতুন কারিকুলামে অভিজ্ঞতাভিত্তিক শিখন।' },
      { name: 'মাধ্যমিক', level: '৯ম–১০ম শ্রেণি', text: 'বিজ্ঞান, মানবিক ও ব্যবসায় শিক্ষা শাখা।' },
    ],
    college: [
      { name: 'বিজ্ঞান', level: 'একাদশ–দ্বাদশ', text: 'পদার্থ, রসায়ন, জীববিজ্ঞান ও উচ্চতর গণিত।' },
      { name: 'মানবিক', level: 'একাদশ–দ্বাদশ', text: 'ইতিহাস, ভূগোল, অর্থনীতি ও পৌরনীতি।' },
      { name: 'ব্যবসায় শিক্ষা', level: 'একাদশ–দ্বাদশ', text: 'হিসাববিজ্ঞান, ব্যবস্থাপনা ও ফিন্যান্স।' },
    ],
    coaching: [
      { name: 'একাডেমিক ব্যাচ', level: 'স্কুল ও কলেজ', text: 'বিষয়ভিত্তিক নিয়মিত ক্লাস ও সাপ্তাহিক পরীক্ষা।' },
      { name: 'ভর্তি প্রস্তুতি', level: 'বিশ্ববিদ্যালয় / মেডিকেল', text: 'মডেল টেস্ট ও প্রশ্ন বিশ্লেষণ।' },
    ],
  };
  const features = [
    { title: 'অভিজ্ঞ শিক্ষকমণ্ডলী', text: 'প্রশিক্ষিত ও যত্নশীল শিক্ষক' },
    { title: 'ডিজিটাল ফলাফল ও হাজিরা', text: 'অভিভাবক মোবাইলেই দেখেন হাজিরা, ফল আর বকেয়া' },
    { title: 'নিরাপদ ক্যাম্পাস', text: 'নিয়ন্ত্রিত প্রবেশ ও সার্বক্ষণিক তত্ত্বাবধান' },
    { title: 'লাইব্রেরি ও কম্পিউটার ল্যাব', text: 'বইয়ের সংগ্রহ ও ইন্টারনেটসহ ল্যাব' },
  ];
  return { values, programs: programs[type] ?? programs.school!, features };
}

/** ফুটারের দরকারি সরকারি লিংক — প্রতিষ্ঠানের ধরন অনুযায়ী */
export function officialLinks(type: string): [string, string][] {
  if (type === 'alia') return [['মাদ্রাসা শিক্ষা বোর্ড', 'https://bmeb.gov.bd'], ['মাদ্রাসা শিক্ষা অধিদপ্তর', 'https://dme.gov.bd']];
  if (type === 'qawmi' || type === 'coaching') return [];
  return [['মাধ্যমিক ও উচ্চশিক্ষা অধিদপ্তর', 'https://dshe.gov.bd'], ['শিক্ষা বোর্ডের ফলাফল', 'https://educationboardresults.gov.bd']];
}

/** ছোট মাসের নাম (নোটিশের তারিখের বাক্সে) */
export const SHORT_MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
