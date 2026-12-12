import Link from 'next/link';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import type { getInstitution } from '@/lib/tenant';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;

/** প্রতিষ্ঠানের পাবলিক ওয়েবসাইটের ওপরের ও নিচের অংশ */
export function SiteFrame({ inst, children, active }: { inst: Inst; children: React.ReactNode; active?: string }) {
  const color = inst.site.color ?? '#1240e0';
  const b = instBase(inst.slug);
  const nav: [string, string, string][] = [
    ['home', 'হোম', b || '/'],
    ['notices', 'নোটিশ', `${b}/notices`],
    ...(inst.site.showResults !== false ? [['results', 'ফলাফল', `${b}/results`] as [string, string, string]] : []),
    ...(inst.site.admissionOpen !== false ? [['apply', 'ভর্তি', `${b}/apply`] as [string, string, string]] : []),
    ['contact', 'যোগাযোগ', `${b}/contact`],
  ];
  return (
    <div style={{ ['--acc' as string]: color, background: '#fff', color: '#0b0f1c', minHeight: '100%' }}>
      <div style={{ background: '#0c1440', color: '#c9d3ff', fontSize: 14, padding: '8px max(5vw,16px)', display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        {inst.phone && <span>{bn(inst.phone)}</span>}
        {inst.email && <span>{inst.email}</span>}
        {inst.eiin && <span>EIIN {bn(inst.eiin)}</span>}
        <Link href="/login" style={{ color: 'inherit', marginLeft: 'auto' }}>লগইন (শিক্ষক / অভিভাবক)</Link>
      </div>
      <header style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '14px max(5vw,16px)', borderBottom: '1px solid #e3e6f0' }}>
        <Link href={b || '/'} style={{ color: 'inherit', textDecoration: 'none', display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="av" style={{ background: color }}>{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name[0]}</div>
          <div><b style={{ fontSize: 22, display: 'block', lineHeight: 1.1 }}>{inst.name}</b><small className="mute">{inst.address}</small></div>
        </Link>
        <nav style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {nav.map(([k, label, href]) => (
            <Link key={k} href={href} style={{ padding: '8px 12px', borderRadius: 8, textDecoration: 'none', fontWeight: 500, ...(active === k ? { background: color, color: '#fff' } : { color: '#0b0f1c' }) }}>{label}</Link>
          ))}
        </nav>
      </header>
      {children}
      <footer style={{ background: '#0c1440', color: '#c9d3ff', padding: '24px max(5vw,16px)', fontSize: 14, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <span>© {bn(new Date().getFullYear())} {inst.name}</span>
        <span>পরিচালিত — শিক্ষাঘর</span>
      </footer>
    </div>
  );
}
