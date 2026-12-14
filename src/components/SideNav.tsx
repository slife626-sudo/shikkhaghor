'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * অ্যাডমিনের বাঁ পাশের মেনু — উপ-মেনু (— নম্বর এন্ট্রি, — ক্যাশ বুক…) মূল মেনুর নিচে খোলা/বন্ধ হয়।
 * যে পাতায় আছেন তার মূল মেনু নিজে থেকে খোলা থাকে; বাকিগুলো ▸ চাপলে খোলে। খোলা-বন্ধ মনে রাখে (এই ব্রাউজারে)।
 */
export type SideItem = { href: string; label: string; external?: boolean; subs: { href: string; label: string; external?: boolean }[] };
export type SideGroup = { group: string; items: SideItem[] };
const KEY = 'sg-side-open';

export function SideNav({ groups, home }: { groups: SideGroup[]; home: string }) {
  const path = (usePathname() || '/').replace(/\/$/, '') || '/';
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setOpen(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* */ }
  }, []);
  const toggle = (k: string, v: boolean) => {
    const next = { ...open, [k]: v };
    setOpen(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* */ }
  };
  const here = (href: string) => (href === home ? path === home : path === href || path.startsWith(href + '/'));
  // ফলাফল কেন্দ্রের উপ-মেনু /result-center/go/… → আসল পাতা /result-center/…, তাই মূল মেনুর পথেও মেলাই
  const inside = (it: SideItem) => here(it.href) || it.subs.some((s) => here(s.href));

  return (
    <>
      {groups.map((g) => (
        <div key={g.group} style={{ display: 'contents' }}>
          <div className="ng">{g.group}</div>
          {g.items.map((it) => {
            const active = inside(it);
            const isOpen = it.subs.length > 0 && (open[it.href] ?? active);
            const exact = here(it.href) && !it.subs.some((s) => here(s.href));
            return (
              <div key={it.href} className={'sn-item' + (active ? ' in' : '')}>
                <div className="sn-row">
                  <Link href={it.href} target={it.external ? '_blank' : undefined} className={exact ? 'on' : undefined} aria-current={exact ? 'page' : undefined}>{it.label}</Link>
                  {it.subs.length > 0 && (
                    <button type="button" className="sn-tg" aria-expanded={isOpen} aria-label={`${it.label} — উপ-মেনু ${isOpen ? 'বন্ধ' : 'খুলুন'}`}
                      onClick={() => toggle(it.href, !isOpen)}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" style={{ transform: isOpen ? 'rotate(90deg)' : undefined, transition: 'transform .15s' }}><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="sn-subs">
                    {it.subs.map((s) => (
                      <Link key={s.href} href={s.href} target={s.external ? '_blank' : undefined} className={here(s.href) ? 'on' : undefined} aria-current={here(s.href) ? 'page' : undefined}>{s.label}</Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
