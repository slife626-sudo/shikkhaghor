'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { adminRest, helpFor } from '@/lib/help';

/** পাতার শিরোনামের পাশে "?" — এই পাতায় কী করা যায় (অ্যাডমিন প্যানেলে; কনফিগারেশন থেকে বন্ধ করা যায়) */
export function HelpButton() {
  const path = usePathname() ?? '';
  const rest = adminRest(path);
  const h = rest === null ? null : helpFor(rest);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => setOpen(false), [path]);
  if (!h) return null;
  return (
    <div className="help-w noprint" ref={box}>
      <button type="button" className="help-btn" aria-label="এই পাতার সাহায্য" aria-expanded={open} onClick={() => setOpen((x) => !x)}>?</button>
      {open && (
        <div className="help-pop" role="dialog" aria-label={h.title}>
          <b>{h.title} — কীভাবে কাজ করবেন</b>
          <ol>{h.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          {h.tip && <p className="help-tip">💡 {h.tip}</p>}
        </div>
      )}
    </div>
  );
}
