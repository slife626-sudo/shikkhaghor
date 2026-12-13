import Link from 'next/link';
import { HeroPattern } from '@/components/SiteArt';
import { instBase } from '@/lib/paths';
import './site-pages.css';

/** ওয়েবসাইটের ভেতরের পাতার ওপরের অংশ: পথনির্দেশ, শিরোনাম, ছোট বর্ণনা — সব পাতায় একই ধাঁচ */
export function SitePageHero({ inst, title, sub, crumb, children }: {
  inst: { slug: string; type: string }; title: string; sub?: string; crumb: string; children?: React.ReactNode;
}) {
  const b = instBase(inst.slug);
  return (
    <section className="sp-hero">
      <HeroPattern kind={inst.type === 'alia' || inst.type === 'qawmi' ? 'madrasa' : 'school'} />
      <div className="ws-in">
        <nav className="sp-crumb" aria-label="পথনির্দেশ"><Link href={b || '/'}>হোম</Link><span aria-hidden>›</span><span>{crumb}</span></nav>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {children}
      </div>
    </section>
  );
}

const ICONS: Record<string, string> = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 14 7 22l5-3 5 3-1.5-8',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  id: 'M3 5h18v14H3zM8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16c.6-1.8 1.8-2.7 3-2.7s2.4.9 3 2.7M14 9h4M14 13h4',
  print: 'M6 9V3h12v6M6 18H4v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6h-2M7 14h10v7H7z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
};
/** ওয়েবসাইটের পাতাগুলোর ছোট আইকন (রেখাচিত্র) */
export function Icon({ name }: { name: keyof typeof ICONS | string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.file} />
    </svg>
  );
}
