import Link from 'next/link';
import { bn } from '@/lib/format';
import type { getInstitution } from '@/lib/tenant';
import { instBase } from '@/lib/paths';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;

/** প্রতিষ্ঠানের পাবলিক ওয়েবসাইটের ওপরের ও নিচের অংশ */
export function SiteFrame({ inst, children }: { inst: Inst; children: React.ReactNode }) {
  const color = inst.site.color ?? '#1240e0';
  return (
    <div style={{ ['--acc' as string]: color, background: '#fff', minHeight: '100%' }}>
      <div style={{ background: '#0c1440', color: '#c9d3ff', fontSize: 14, padding: '8px max(5vw,16px)', display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        {inst.phone && <span>{bn(inst.phone)}</span>}
        {inst.email && <span>{inst.email}</span>}
        {inst.eiin && <span>EIIN {bn(inst.eiin)}</span>}
        <Link href="/login" style={{ color: 'inherit', marginLeft: 'auto' }}>লগইন</Link>
      </div>
      <header style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '14px max(5vw,16px)', borderBottom: '1px solid #e3e6f0' }}>
        <div className="av" style={{ background: color }}>
          {inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name[0]}
        </div>
        <Link href={instBase(inst.slug) || '/'} style={{ color: 'inherit', textDecoration: 'none' }}>
          <b style={{ fontSize: 22, display: 'block', lineHeight: 1.1 }}>{inst.name}</b>
          <small className="mute">{inst.address}</small>
        </Link>
      </header>
      {children}
      <footer style={{ background: '#0c1440', color: '#c9d3ff', padding: '24px max(5vw,16px)', fontSize: 14, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <span>© {bn(new Date().getFullYear())} {inst.name}</span>
        <span>পরিচালিত — শিক্ষাঘর</span>
      </footer>
    </div>
  );
}
