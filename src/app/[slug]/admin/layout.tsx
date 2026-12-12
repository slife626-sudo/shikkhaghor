import Link from 'next/link';
import { logout } from '@/app/login/actions';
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
    ['/hifz', 'হিফজ বিভাগ', ['admin', 'teacher']],
    ['/academic', 'একাডেমিক সেটআপ', ['admin']],
  ] },
  { group: 'ফিন্যান্স', items: [
    ['/finance', 'হিসাব কেন্দ্র', ['admin', 'accountant']],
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
  { group: 'প্রশাসন', items: [['/users', 'কর্মচারী ও লগইন', ['admin']], ['/settings', 'সেটিংস ও ওয়েবসাইট', ['admin']]] },
];

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, role, session } = await requireMember(slug);
  const base = `${instBase(slug)}/admin`;
  return (
    <div className="app">
      <nav className="side" aria-label="প্রধান মেনু">
        <div className="brand"><b>{inst.name}</b><span>{term(inst.type).label} · {session.name}</span></div>
        {NAV.map((g) => {
          const items = g.items.filter((i) => i[2].includes(role));
          if (!items.length) return null;
          return (
            <div key={g.group} style={{ display: 'contents' }}>
              <div className="ng">{g.group}</div>
              {items.map(([href, label]) => <Link key={href} href={base + href}>{label}</Link>)}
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
