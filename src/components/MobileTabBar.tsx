'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import './app-shell.css';

/** মোবাইলে নিচের মেনু (৭৬০px-এর নিচে দেখায়) + "আরও" চাপলে নিচ থেকে ওঠা শিট */

export type MTab = { href: string; label: string; icon: string; exact?: boolean };
export type MSheetItem = { href: string; label: string; mark: string; tone: 'g' | 'b' | 'y' | 'p'; external?: boolean };
export type MSheetGroup = { title: string; items: MSheetItem[] };

const ICONS: Record<string, string> = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  cash: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  chart: 'M4 19V5M4 19h16M8 15l3-4 3 2 5-6',
  doc: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5',
  apply: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  user: 'M20 21a8 8 0 1 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  plus: 'M12 5v14M5 12h14',
  pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
};

export function MIcon({ name, size = 22, sw = 1.8 }: { name: string; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.doc} />
    </svg>
  );
}

export function MobileTabBar({ tabs, more, kind = 'admin' }: {
  tabs: MTab[];
  more?: { label: string; icon: string; title: string; groups: MSheetGroup[]; search?: boolean; footer?: React.ReactNode };
  kind?: 'admin' | 'site' | 'portal';
}) {
  const path = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const sheet = useRef<HTMLDivElement>(null);

  // পাতা বদলালে শিট বন্ধ
  useEffect(() => { setOpen(false); setQ(''); }, [path]);
  useEffect(() => {
    if (!open) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheet.current?.focus();
    return () => { document.body.style.overflow = old; };
  }, [open]);

  const norm = (h: string) => (h.split('#')[0].split('?')[0].replace(/\/$/, '') || '/');
  const isOn = (t: MTab) => {
    const h = norm(t.href);
    if (!h || t.href.includes('#')) return false;
    return t.exact ? path.replace(/\/$/, '') === h.replace(/\/$/, '') || (h === '/' && path === '/') : path === h || path.startsWith(h + '/');
  };
  const groups = useMemo(() => {
    const k = q.trim();
    if (!more || !k) return more?.groups ?? [];
    return more.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.label.includes(k) || g.title.includes(k)) })).filter((g) => g.items.length);
  }, [more, q]);
  const cols = tabs.length + (more ? 1 : 0);

  return (
    <>
      <div className="ma-bar-space" aria-hidden="true" />
      <nav className={`ma-bar ma-${kind}`} aria-label="মোবাইল মেনু" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {tabs.map((t) => {
          const on = isOn(t);
          return (
            <Link key={t.href + t.label} href={t.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
              <span className="ic"><MIcon name={t.icon} sw={on ? 2 : 1.8} /></span>{t.label}
            </Link>
          );
        })}
        {more && (
          <button type="button" className={open ? 'on' : undefined} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <span className="ic"><MIcon name={more.icon} sw={open ? 2 : 1.8} /></span>{more.label}
          </button>
        )}
      </nav>

      {more && open && (
        <div className="ma-sheet-wrap" onClick={() => setOpen(false)}>
          <div className="ma-sheet" role="dialog" aria-modal="true" aria-label={more.title} tabIndex={-1} ref={sheet}
            onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
            <span className="grip" aria-hidden="true" />
            <div className="hd">
              <h2>{more.title}</h2>
              <button type="button" className="x" aria-label="বন্ধ করুন" onClick={() => setOpen(false)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            {more.search && (
              <label className="search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="মেনু খুঁজুন" aria-label="মেনু খুঁজুন" />
              </label>
            )}
            {groups.map((g) => (
              <section key={g.title}>
                <h3>{g.title}</h3>
                <div className="tiles">
                  {g.items.map((i) => (
                    <Link key={i.href + i.label} href={i.href} className="tile" target={i.external ? '_blank' : undefined} onClick={() => setOpen(false)}>
                      <span className={`mk t-${i.tone}`}>{i.mark}</span>{i.label}
                    </Link>
                  ))}
                </div>
              </section>
            ))}
            {!groups.length && <p className="none">কিছু পাওয়া যায়নি</p>}
            {more.footer && <div className="foot">{more.footer}</div>}
          </div>
        </div>
      )}
    </>
  );
}
