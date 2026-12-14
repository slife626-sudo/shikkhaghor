/**
 * ড্যাশবোর্ডের "দ্রুত কাজ" বোতাম — কোনগুলো দেখাবে তা কনফিগারেশন → ড্যাশবোর্ড থেকে।
 * ভূমিকা আর বন্ধ মডিউল অনুযায়ী নিজে থেকে বাদ যায়। ব্রাউজার ও সার্ভার দুদিকেই চলে।
 */
import { pathEnabled, type AppConfig } from './config';
import type { NavRole } from './admin-nav';

export type QuickItem = { key: string; label: string; icon: string; path: string; roles: NavRole[]; tone: number };
export const QUICK: QuickItem[] = [
  { key: 'fee', label: 'ফি আদায়', icon: 'cash', path: '/students', roles: ['admin', 'accountant'], tone: 1 },
  { key: 'attendance', label: 'হাজিরা', icon: 'check', path: '/attendance', roles: ['admin', 'teacher'], tone: 0 },
  { key: 'marks', label: 'নম্বর এন্ট্রি', icon: 'chart', path: '/result-center/go/entry', roles: ['admin', 'teacher'], tone: 2 },
  { key: 'admit', label: 'নতুন ভর্তি', icon: 'plus', path: '/students/new', roles: ['admin'], tone: 3 },
  { key: 'voucher', label: 'খরচ / ভাউচার', icon: 'pen', path: '/finance/vouchers', roles: ['admin', 'accountant'], tone: 1 },
  { key: 'donation', label: 'দান গ্রহণ', icon: 'heart', path: '/lillah', roles: ['admin', 'accountant'], tone: 3 },
  { key: 'bill', label: 'নতুন বিল', icon: 'doc', path: '/finance/bills', roles: ['admin', 'accountant'], tone: 2 },
  { key: 'verify', label: 'পেমেন্ট যাচাই', icon: 'shield', path: '/verify', roles: ['admin', 'accountant'], tone: 0 },
  { key: 'transactions', label: 'সব লেনদেন', icon: 'list', path: '/finance/transactions', roles: ['admin', 'accountant'], tone: 2 },
  { key: 'dues', label: 'বকেয়া তালিকা', icon: 'cash', path: '/fees', roles: ['admin', 'accountant'], tone: 1 },
  { key: 'notice', label: 'নোটিশ দিন', icon: 'bell', path: '/notices', roles: ['admin'], tone: 3 },
  { key: 'admissions', label: 'ভর্তি আবেদন', icon: 'apply', path: '/admissions', roles: ['admin'], tone: 0 },
  { key: 'staff', label: 'কর্মচারী হাজিরা', icon: 'users', path: '/staff-attendance', roles: ['admin'], tone: 2 },
];
export const DEFAULT_QUICK = ['fee', 'attendance', 'marks', 'admit', 'voucher', 'notice'];

/** এই ব্যবহারকারীর জন্য — বাছাইয়ের ক্রমে, ভূমিকা ও মডিউল মিলিয়ে */
export function quickFor(role: NavRole, cfg: AppConfig) {
  const by = new Map(QUICK.map((q) => [q.key, q]));
  return cfg.dashboard.quick.map((k) => by.get(k)).filter((q): q is QuickItem => Boolean(q) && q!.roles.includes(role) && pathEnabled(cfg, q!.path));
}
