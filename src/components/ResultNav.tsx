import Link from 'next/link';

const TABS: [string, string, boolean][] = [
  ['', 'সারসংক্ষেপ', false],
  ['/entry', 'নম্বর এন্ট্রি', false],
  ['/settings', 'নিয়ম ও বিষয়', true],
  ['/optional', '৪র্থ বিষয়', true],
  ['/tabulation', 'টেবুলেশন', false],
  ['/marksheets', 'মার্কশিট', false],
  ['/analytics', 'বিশ্লেষণ', false],
  ['/reviews', 'পুনঃনিরীক্ষণ', true],
];

/** ফলাফল কেন্দ্রে একটা পরীক্ষার পাতাগুলোর ট্যাব */
export function ResultNav({ base, active, admin }: { base: string; active: string; admin: boolean }) {
  return (
    <nav className="row noprint" aria-label="ফলাফল কেন্দ্রের পাতা" style={{ gap: 6 }}>
      {TABS.filter((t) => admin || !t[2]).map(([href, label]) => (
        <Link key={href} href={base + href} className={'btn s' + (active === href ? ' p' : '')} aria-current={active === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
