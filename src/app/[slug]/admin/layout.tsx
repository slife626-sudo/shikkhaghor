import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { getConfig, pathEnabled } from '@/lib/config';
import { requireMember, type Role } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { instBase } from '@/lib/paths';

const NAV: { group: string; items: [string, string, Role[]][] }[] = [
  { group: 'ওভারভিউ', items: [['', 'ড্যাশবোর্ড', ['admin', 'teacher', 'accountant']]] },
  { group: 'একাডেমিক্স', items: [
    ['/students', 'শিক্ষার্থী', ['admin', 'teacher', 'accountant']],
    ['/attendance', 'হাজিরা', ['admin', 'teacher']],
    ['/exams', 'পরীক্ষা ও ফলাফল', ['admin', 'teacher']],
    ['/result-center', 'ফলাফল কেন্দ্র', ['admin', 'teacher']],
    ['/result-center/go/entry', '— নম্বর এন্ট্রি', ['admin', 'teacher']],
    ['/result-center/go/tabulation', '— টেবুলেশন', ['admin', 'teacher']],
    ['/result-center/go/marksheets', '— মার্কশিট (QR)', ['admin', 'teacher']],
    ['/v', '— যাচাই পাতা ↗', ['admin', 'teacher']],
    ['/hifz', 'হিফজ বিভাগ', ['admin', 'teacher']],
    ['/academic', 'একাডেমিক সেটআপ', ['admin']],
  ] },
  { group: 'ফিন্যান্স', items: [
    ['/finance', 'হিসাব কেন্দ্র', ['admin', 'accountant']],
    ['/finance/cashbook', '— ক্যাশ বুক', ['admin', 'accountant']],
    ['/finance/dues', '— বকেয়া বিশ্লেষণ', ['admin', 'accountant']],
    ['/finance/vouchers', '— ভাউচার', ['admin', 'accountant']],
    ['/finance/payroll', '— বেতন-ভাতা', ['admin']],
    ['/finance/reports', '— আর্থিক রিপোর্ট', ['admin', 'accountant']],
    ['/fees', 'ফি ও বকেয়া', ['admin', 'accountant']],
    ['/verify', 'পেমেন্ট যাচাই', ['admin', 'accountant']],
    ['/accounts', 'আয়-ব্যয়', ['admin', 'accountant']],
  ] },
  { group: 'আবাসিক ও লিল্লাহ', items: [
    ['/hostel', 'হোস্টেল', ['admin', 'accountant']],
    ['/lillah', 'লিল্লাহ বোর্ডিং ও দান', ['admin', 'accountant']],
  ] },
  { group: 'যোগাযোগ', items: [
    ['/notices', 'নোটিশ', ['admin', 'teacher', 'accountant']],
    ['/admissions', 'অনলাইন ভর্তি', ['admin']],
  ] },
  { group: 'কর্মচারী', items: [
    ['/staff-attendance', 'কর্মচারী হাজিরা', ['admin']],
    ['/my-attendance', 'আমার হাজিরা (মোবাইল)', ['admin', 'teacher', 'accountant']],
  ] },
  { group: 'প্রশাসন', items: [['/users', 'কর্মচারী ও লগইন', ['admin']], ['/settings', 'সেটিংস ও ওয়েবসাইট', ['admin']], ['/settings/config', '— কনফিগারেশন', ['admin']]] },
];

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, role, session } = await requireMember(slug);
  const base = `${instBase(slug)}/admin`;
  const cfg = getConfig(inst.site, inst.type);
  return (
    <div className="app">
      <nav className="side" aria-label="প্রধান মেনু">
        <div className="brand"><b>{inst.name}</b><span>{term(inst.type, inst.site).label} · {session.name}</span></div>
        {NAV.map((g) => {
          // কনফিগারেশনে বন্ধ করা মডিউল মেনুতে দেখায় না
          const items = g.items.filter((i) => i[2].includes(role) && pathEnabled(cfg, i[0]));
          if (!items.length) return null;
          return (
            <div key={g.group} style={{ display: 'contents' }}>
              <div className="ng">{g.group}</div>
              {items.map(([href, label]) => {
                // "— " দিয়ে শুরু = উপ-মেনু (ছোট করে); "/v" = সবার জন্য খোলা যাচাই পাতা, নতুন ট্যাবে
                const sub = label.startsWith('— ');
                const style = sub ? { fontSize: 14, minHeight: 34, paddingBlock: 5, opacity: 0.85 } : undefined;
                return href === '/v'
                  ? <Link key={href} href="/v" target="_blank" style={style}>{label}</Link>
                  : <Link key={href} href={base + href} style={style}>{label}</Link>;
              })}
            </div>
          );
        })}
        <Link href={instBase(slug) || '/'} target="_blank">পাবলিক ওয়েবসাইট ↗</Link>
        <Link href="/account">আমার অ্যাকাউন্ট</Link>
        {session.platform && <Link href="/platform">← প্ল্যাটফর্ম</Link>}
        <form action={logout}><button className="btn s">লগআউট</button></form>
      </nav>
      <div>{children}</div>
    </div>
  );
}
