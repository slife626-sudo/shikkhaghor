import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inst, guardian } = await requireGuardian(slug);
  const color = inst.site.color ?? '#1240e0';
  return (
    <div style={{ ['--acc' as string]: color, minHeight: '100%' }}>
      <header style={{ background: '#0c1440', color: '#fff', padding: '12px max(4vw,16px)', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Link href={`${instBase(slug)}/portal`} style={{ color: '#fff', textDecoration: 'none' }}>
          <b style={{ fontSize: 20 }}>{inst.name}</b><br /><small style={{ color: '#9fb0ff' }}>অভিভাবক পোর্টাল · {guardian.name}</small>
        </Link>
        <span className="row" style={{ flex: 'none' }}>
          <Link className="btn s" href="/account">আমার অ্যাকাউন্ট</Link>
          <form action={logout}><button className="btn s">লগআউট</button></form>
        </span>
      </header>
      {children}
    </div>
  );
}
