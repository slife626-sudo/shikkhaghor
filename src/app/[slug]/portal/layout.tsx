import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { MobileTabBar } from '@/components/MobileTabBar';
import { getConfig, pathEnabled } from '@/lib/config';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';

/** গুগলে আসবে না */
export const metadata = { robots: { index: false, follow: false } };

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, guardian, kids } = await requireGuardian(slug);
  const color = inst.site.color ?? '#1240e0';
  const pcfg = getConfig(inst.site, inst.type);
  const mobile = pcfg.mobile.portalTabs;
  const fb = pathEnabled(pcfg, '/feedback');
  const base = `${instBase(slug)}/portal`;
  return (
    <div className={mobile ? 'ma-por' : undefined} style={{ ['--acc' as string]: color, minHeight: '100%' }}>
      <header className="pt-head" style={{ background: '#0c1440', color: '#fff', padding: '12px max(4vw,16px)', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Link href={base} style={{ color: '#fff', textDecoration: 'none' }}>
          <b style={{ fontSize: 20 }}>{inst.name}</b><br /><small style={{ color: '#9fb0ff' }}>অভিভাবক পোর্টাল · {guardian.name}</small>
        </Link>
        <span className="row" style={{ flex: 'none' }}>
          {fb && <Link className="btn s" href={`${base}/feedback`}>মতামত ও অভিযোগ</Link>}
          <Link className="btn s" href="/account">আমার অ্যাকাউন্ট</Link>
          <form action={logout}><button className="btn s">লগআউট</button></form>
        </span>
      </header>
      {children}
      {mobile && (
        <MobileTabBar
          kind="portal"
          tabs={[
            { href: base, label: 'হোম', icon: 'home', exact: true },
            { href: `${base}#fees`, label: 'ফি', icon: 'cash' },
            { href: `${base}#results`, label: 'ফলাফল', icon: 'chart' },
          ]}
          more={{
            label: 'প্রোফাইল', icon: 'user', title: guardian.name,
            groups: [
              ...(kids.length ? [{ title: 'সন্তান', items: kids.map((k) => ({ href: `${base}?c=${k.id}`, label: k.name, mark: k.name.trim()[0] ?? '', tone: 'g' as const })) }] : []),
              { title: 'দ্রুত যান', items: [
                { href: `${base}#attendance`, label: 'হাজিরা', mark: 'হা', tone: 'b' as const },
                { href: `${base}#receipts`, label: 'রসিদ', mark: 'র', tone: 'y' as const },
                ...(fb ? [{ href: `${base}/feedback`, label: 'মতামত ও অভিযোগ', mark: 'ম', tone: 'b' as const }] : []),
                { href: `${base}#notices`, label: 'নোটিশ', mark: 'নো', tone: 'p' as const },
                { href: instBase(slug) || '/', label: 'ওয়েবসাইট', mark: 'ও', tone: 'g' as const },
              ] },
            ],
            footer: (
              <>
                <Link href="/account">আমার অ্যাকাউন্ট</Link>
                <form action={logout}><button>লগআউট</button></form>
              </>
            ),
          }}
        />
      )}
    </div>
  );
}
