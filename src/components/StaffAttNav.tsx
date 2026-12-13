import Link from 'next/link';

const TABS: [string, string][] = [
  ['', 'আজ'], ['/register', 'মাসিক রেজিস্টার'], ['/leaves', 'ছুটি'], ['/members', 'কর্মী'], ['/setup', 'লোকেশন ও শিফট'],
];

/** কর্মচারী হাজিরার পাতাগুলোর ট্যাব */
export function StaffAttNav({ base, active, pending = 0 }: { base: string; active: string; pending?: number }) {
  return (
    <nav className="row noprint" aria-label="কর্মচারী হাজিরার পাতা" style={{ gap: 6 }}>
      {TABS.map(([href, label]) => (
        <Link key={href} href={base + href} className={'btn s' + (active === href ? ' p' : '')} aria-current={active === href ? 'page' : undefined} style={{ flex: 'none' }}>
          {label}{href === '/leaves' && pending > 0 ? ` (${pending.toLocaleString('bn-BD')})` : ''}
        </Link>
      ))}
    </nav>
  );
}
