import Link from 'next/link';

const TABS: [string, string, boolean][] = [
  ['', 'ড্যাশবোর্ড', false],
  ['/structure', 'ফি কাঠামো', true],
  ['/generate', 'ইনভয়েস তৈরি', false],
  ['/concessions', 'ছাড় ও বৃত্তি', false],
  ['/dues', 'বকেয়া', false],
  ['/accounts', 'হিসাব ও স্থানান্তর', false],
  ['/cashbook', 'ক্যাশ বুক', false],
  ['/transactions', 'সব লেনদেন', false],
  ['/vouchers', 'ভাউচার', false],
  ['/bills', 'অন্যদের বিল', false],
  ['/budget', 'বাজেট', false],
  ['/payroll', 'বেতন-ভাতা', true],
  ['/reports', 'রিপোর্ট', false],
  ['/trash', 'বাতিল তালিকা', false],
  ['/audit', 'অডিট', true],
];

/** হিসাব কেন্দ্রের পাতাগুলোর ট্যাব; adminOnly ট্যাব হিসাবরক্ষক দেখেন না */
export function FinanceNav({ base, active, admin }: { base: string; active: string; admin: boolean }) {
  return (
    <nav className="row noprint" aria-label="হিসাব কেন্দ্রের পাতা" style={{ gap: 6 }}>
      {TABS.filter((t) => admin || !t[2]).map(([href, label]) => (
        <Link key={href} href={base + href} className={'btn s' + (active === href ? ' p' : '')} aria-current={active === href ? 'page' : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
