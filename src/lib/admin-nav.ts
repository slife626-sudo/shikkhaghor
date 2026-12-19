/**
 * অ্যাডমিন প্যানেলের মেনু — ডেস্কটপের বাঁ পাশের মেনু আর মোবাইলের "আরও" শিট দুটোই এখান থেকে।
 * "— " দিয়ে শুরু = উপ-মেনু। ব্রাউজার ও সার্ভার দুদিকেই চলে।
 */
import { pathEnabled, type AppConfig } from './config';

export type NavRole = 'admin' | 'teacher' | 'accountant';
export type NavGroup = { group: string; tone: 'g' | 'b' | 'y' | 'p'; items: [string, string, NavRole[]][] };

export const ADMIN_NAV: NavGroup[] = [
  { group: 'ওভারভিউ', tone: 'g', items: [
    ['', 'ড্যাশবোর্ড', ['admin', 'teacher', 'accountant']],
    ['/reports', 'সামগ্রিক রিপোর্ট', ['admin', 'accountant']],
  ] },
  { group: 'একাডেমিক্স', tone: 'g', items: [
    ['/students', 'শিক্ষার্থী', ['admin', 'teacher', 'accountant']],
    ['/students/guardian-logins', '— অভিভাবকের লগইন', ['admin']],
    ['/students/start', '— সিস্টেম শুরুর প্রস্তুতি', ['admin']],
    ['/certificates', '— সনদপত্র', ['admin']],
    ['/attendance', 'হাজিরা', ['admin', 'teacher']],
    ['/exams', 'পরীক্ষা ও ফলাফল', ['admin', 'teacher']],
    ['/routine', 'ক্লাস রুটিন', ['admin', 'teacher']],
    ['/questions', 'প্রশ্নপত্র', ['admin', 'teacher']],
    ['/questions/bank', '— প্রশ্নব্যাংক', ['admin', 'teacher']],
    ['/result-center', 'ফলাফল কেন্দ্র', ['admin', 'teacher']],
    ['/result-center/go/entry', '— নম্বর এন্ট্রি', ['admin', 'teacher']],
    ['/result-center/go/tabulation', '— টেবুলেশন', ['admin', 'teacher']],
    ['/result-center/go/marksheets', '— মার্কশিট (QR)', ['admin', 'teacher']],
    ['/v', '— যাচাই পাতা ↗', ['admin', 'teacher']],
    ['/hifz', 'হিফজ বিভাগ', ['admin', 'teacher']],
    ['/academic', 'একাডেমিক সেটআপ', ['admin']],
    ['/academic/year-end', '— বর্ষ সমাপনী ও উন্নীতকরণ', ['admin']],
  ] },
  { group: 'ফিন্যান্স', tone: 'y', items: [
    ['/finance', 'হিসাব কেন্দ্র', ['admin', 'accountant']],
    ['/finance/cashbook', '— ক্যাশ বুক', ['admin', 'accountant']],
    ['/finance/dues', '— বকেয়া বিশ্লেষণ', ['admin', 'accountant']],
    ['/finance/vouchers', '— ভাউচার', ['admin', 'accountant']],
    ['/finance/payroll', '— বেতন-ভাতা', ['admin']],
    ['/finance/reports', '— আর্থিক রিপোর্ট', ['admin', 'accountant']],
    ['/finance/transactions', '— সব লেনদেন', ['admin', 'accountant']],
    ['/finance/bills', '— অন্যদের বিল', ['admin', 'accountant']],
    ['/online-pay', '— অনলাইন পেমেন্ট', ['admin', 'accountant']],
    ['/fees', 'ফি ও বকেয়া', ['admin', 'accountant']],
    ['/verify', 'পেমেন্ট যাচাই', ['admin', 'accountant']],
    ['/accounts', 'আয়-ব্যয়', ['admin', 'accountant']],
  ] },
  { group: 'আবাসিক ও লিল্লাহ', tone: 'y', items: [
    ['/hostel', 'হোস্টেল', ['admin', 'accountant']],
    ['/lillah', 'লিল্লাহ বোর্ডিং ও দান', ['admin', 'accountant']],
  ] },
  { group: 'যোগাযোগ', tone: 'b', items: [
    ['/notices', 'নোটিশ', ['admin', 'teacher', 'accountant']],
    ['/admissions', 'অনলাইন ভর্তি', ['admin']],
    ['/feedback', 'মতামত ও অভিযোগ', ['admin']],
  ] },
  { group: 'কর্মচারী', tone: 'p', items: [
    ['/staff-attendance', 'কর্মচারী হাজিরা', ['admin']],
    ['/my-attendance', 'আমার হাজিরা (মোবাইল)', ['admin', 'teacher', 'accountant']],
  ] },
  { group: 'প্রশাসন', tone: 'p', items: [['/users', 'কর্মচারী ও লগইন', ['admin']], ['/settings', 'সেটিংস ও ওয়েবসাইট', ['admin']], ['/settings/config', '— কনফিগারেশন', ['admin']]] },
];

/** ভূমিকা ও কনফিগারেশন অনুযায়ী দেখানোর মতো মেনু */
export function visibleNav(role: NavRole, cfg: AppConfig) {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => i[2].includes(role) && pathEnabled(cfg, i[0])) })).filter((g) => g.items.length);
}

/** মোবাইলের নিচের মেনু: হোম + প্রথম ৩টি পাওয়া যায় এমন ঘর + আরও */
const TAB_CANDIDATES: [string, string, string][] = [
  ['/attendance', 'হাজিরা', 'check'],
  ['/students', 'শিক্ষার্থী', 'users'],
  ['/fees', 'ফি', 'cash'],
  ['/verify', 'যাচাই', 'shield'],
  ['/exams', 'পরীক্ষা', 'chart'],
  ['/notices', 'নোটিশ', 'doc'],
];
export function adminTabs(role: NavRole, cfg: AppConfig) {
  const allowed = new Set(visibleNav(role, cfg).flatMap((g) => g.items.map((i) => i[0])));
  return [['', 'হোম', 'home'] as [string, string, string], ...TAB_CANDIDATES.filter(([p]) => allowed.has(p)).slice(0, 3)];
}

/** শিটের টাইলে বসানো ছোট অক্ষর — নামের প্রথম যুক্তাক্ষর/অক্ষর (কার-চিহ্নসহ) */
export function shortMark(label: string) {
  const t = label.replace(/^—\s*/, '').trim();
  const m = t.match(/^[ঀ-৿](?:্[ঀ-৿])*[া-ৌৗঁ-ঃ]?/);
  return m ? m[0] : t.slice(0, 1);
}
