import { Noto_Serif_Bengali } from 'next/font/google';
import Link from 'next/link';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { httpsUrl, officialLinks, palette } from '@/lib/site';
import type { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import './site.css';

const serif = Noto_Serif_Bengali({ subsets: ['bengali'], weight: ['600', '700', '800'], variable: '--font-serif', display: 'swap' });

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;

/** প্রতিষ্ঠানের পাবলিক ওয়েবসাইটের ওপরের ও নিচের অংশ — সব পাবলিক পাতায় একই */
export function SiteFrame({ inst, children, active }: { inst: Inst; children: React.ReactNode; active?: string }) {
  const s = inst.site;
  const p = palette(s.color);
  const b = instBase(inst.slug);
  const home = b || '/';
  const T = term(inst.type, inst.site);
  const nav: [string, string, string][] = [
    ['home', 'হোম', home],
    ['about', 'আমাদের সম্পর্কে', `${b}/#about`],
    ['notices', 'নোটিশ', `${b}/notices`],
    ...(s.showResults !== false ? [['results', 'ফলাফল', `${b}/results`] as [string, string, string]] : []),
    ...(s.gallery?.length ? [['gallery', 'গ্যালারি', `${b}/#gallery`] as [string, string, string]] : []),
    ['contact', 'যোগাযোগ', `${b}/contact`],
  ];
  const office = (s.officeHours || '').split(/\r?\n/)[0];
  const fb = httpsUrl(s.facebook ?? ''), yt = httpsUrl(s.youtube ?? '');
  const links = officialLinks(inst.type);

  return (
    <div className={`ws ${serif.variable}`} style={{ ['--acc' as string]: p.acc, ['--acc-d' as string]: p.dark, ['--acc-s' as string]: p.soft }}>
      <div className="ws-top">
        <div className="ws-in">
          {inst.phone && <a href={`tel:${inst.phone}`}>☎ {bn(inst.phone)}</a>}
          {inst.email && <a href={`mailto:${inst.email}`}>✉ {inst.email}</a>}
          {inst.eiin && <span>EIIN {bn(inst.eiin)}</span>}
          {office && <span>{office}</span>}
          <span className="end">
            <Link href="/v">মার্কশিট যাচাই</Link>
            <Link href="/login" className="gold">লগইন — শিক্ষক / অভিভাবক</Link>
          </span>
        </div>
      </div>

      <header className="ws-head">
        <div className="ws-in">
          <Link href={home} className="ws-brand">
            <span className="ws-logo">{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name[0]}</span>
            <span>
              <b>{inst.name}</b>
              <small>{[inst.address, inst.established ? `প্রতিষ্ঠিত ${bn(inst.established)}` : ''].filter(Boolean).join(' · ') || T.label}</small>
            </span>
          </Link>
          <details className="ws-menu"><summary>☰ মেনু</summary></details>
          <nav className="ws-nav" aria-label="প্রধান মেনু">
            {nav.map(([k, label, href]) => <Link key={k} href={href} className={active === k ? 'on' : undefined} aria-current={active === k ? 'page' : undefined}>{label}</Link>)}
            {s.admissionOpen !== false && <Link href={`${b}/apply`} className="cta">ভর্তির আবেদন</Link>}
          </nav>
        </div>
      </header>

      <div className="ws-page">{children}</div>

      <footer className="ws-foot">
        <div className="ws-in cols">
          <div>
            <span className="name">{inst.name}</span>
            {s.heroSubtitle && <span>{s.heroSubtitle.split(/[।\n]/)[0]}</span>}
            <span>{[inst.eiin ? `EIIN ${bn(inst.eiin)}` : '', T.label].filter(Boolean).join(' · ')}</span>
          </div>
          <div>
            <b>প্রতিষ্ঠান</b>
            <Link href={`${b}/#about`}>আমাদের সম্পর্কে</Link>
            <Link href={`${b}/notices`}>নোটিশ ও ডাউনলোড</Link>
            {s.gallery?.length ? <Link href={`${b}/#gallery`}>গ্যালারি</Link> : null}
            <Link href={`${b}/contact`}>যোগাযোগ</Link>
          </div>
          <div>
            <b>শিক্ষার্থী ও অভিভাবক</b>
            {s.showResults !== false && <Link href={`${b}/results`}>ফলাফল</Link>}
            <Link href="/v">মার্কশিট যাচাই</Link>
            <Link href="/login">অভিভাবক পোর্টাল</Link>
            {s.admissionOpen !== false && <Link href={`${b}/apply`}>ভর্তির আবেদন</Link>}
          </div>
          {(links.length > 0 || fb || yt) && (
            <div>
              <b>দরকারি লিংক</b>
              {links.map(([l, u]) => <a key={u} href={u} target="_blank" rel="noopener noreferrer">{l} ↗</a>)}
              {fb && <a href={fb} target="_blank" rel="noopener noreferrer">ফেসবুক পেজ ↗</a>}
              {yt && <a href={yt} target="_blank" rel="noopener noreferrer">ইউটিউব ↗</a>}
            </div>
          )}
        </div>
        <div className="ws-in bottom">
          <span>© {bn(new Date().getFullYear())} {inst.name}</span>
          <span>পরিচালিত — শিক্ষাঘর</span>
        </div>
      </footer>
    </div>
  );
}
