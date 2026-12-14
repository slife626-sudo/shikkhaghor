'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * অ্যাডমিনের বাঁ পাশের মেনু — উপ-মেনু (— নম্বর এন্ট্রি, — ক্যাশ বুক…) মূল মেনুর নিচে খোলা/বন্ধ হয়।
 * দলের শিরোনাম (একাডেমিক্স, ফিন্যান্স, প্রশাসন…) চাপলে পুরো দল খোলা/বন্ধ হয়।
 * যে পাতায় আছেন তার দল আর মূল মেনু নিজে থেকে খোলা থাকে; বাকিগুলো চাপলে খোলে। খোলা-বন্ধ মনে রাখে (এই ব্রাউজারে)।
 * সরু পর্দায় (মেনু ওপরে আড়াআড়ি) দলের শিরোনাম দেখায় না, তাই সেখানে সব দল খোলা থাকে (globals.css)।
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
      {groups.map((g) => {
        // এক ঘরের দল (ওভারভিউ) খোলা-বন্ধের দরকার নেই
        const one = g.items.length === 1 && !g.items[0].subs.length;
        const gActive = g.items.some(inside);
        const gOpen = one || (open['g:' + g.group] ?? gActive);
        return (
        <div key={g.group} className={'sn-g' + (gOpen ? '' : ' closed')}>
          {one ? <div className="ng">{g.group}</div> : (
            <button type="button" className="ng sn-gh" aria-expanded={gOpen} onClick={() => toggle('g:' + g.group, !gOpen)}>
              <span>{g.group}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true" style={{ transform: gOpen ? 'rotate(90deg)' : undefined, transition: 'transform .15s' }}><path d="M9 6l6 6-6 6" /></svg>
            </button>
          )}
          <div className="sn-body">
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
        </div>
        );
      })}
    </>
  );
}
