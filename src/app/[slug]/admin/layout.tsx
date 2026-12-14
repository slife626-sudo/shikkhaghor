import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { MobileTabBar, type MSheetGroup } from '@/components/MobileTabBar';
import { ADMIN_NAV, adminTabs, shortMark, visibleNav } from '@/lib/admin-nav';
import { getConfig, pathEnabled } from '@/lib/config';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { instBase } from '@/lib/paths';

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, role, session } = await requireMember(slug);
  const base = `${instBase(slug)}/admin`;
  const cfg = getConfig(inst.site, inst.type);
  const mobile = cfg.mobile.adminTabs;
  // মোবাইলের "আরও" শিট: একই মেনু, টাইল হিসেবে (ড্যাশবোর্ড বাদ — সেটা নিচের "হোম")
  const groups: MSheetGroup[] = mobile ? visibleNav(role, cfg).map((g) => ({
    title: g.group,
    items: g.items.filter(([h]) => h !== '').map(([h, label]) => {
      const l = label.replace(/^—\s*/, '').replace(/\s*↗$/, '');
      return { href: h === '/v' ? '/v' : base + h, label: l, mark: shortMark(l), tone: g.tone, external: h === '/v' };
    }),
  })).filter((g) => g.items.length) : [];
  return (
    <div className={mobile ? 'app ma-adm' : 'app'}>
      <nav className="side" aria-label="প্রধান মেনু">
        <div className="brand"><b>{inst.name}</b><span>{term(inst.type, inst.site).label} · {session.name}</span></div>
        {ADMIN_NAV.map((g) => {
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
      <div>
        {children}
        {mobile && (
          <MobileTabBar
            kind="admin"
            tabs={adminTabs(role, cfg).map(([h, label, icon]) => ({ href: base + h, label, icon, exact: h === '' }))}
            more={{
              label: 'আরও', icon: 'menu', title: 'সব মেনু', search: true, groups,
              footer: (
                <>
                  <Link href="/account">আমার অ্যাকাউন্ট</Link>
                  <Link href={instBase(slug) || '/'} target="_blank">পাবলিক ওয়েবসাইট ↗</Link>
                  {session.platform && <Link href="/platform">← প্ল্যাটফর্ম</Link>}
                  <form action={logout}><button>লগআউট</button></form>
                </>
              ),
            }}
          />
        )}
      </div>
    </div>
  );
}
