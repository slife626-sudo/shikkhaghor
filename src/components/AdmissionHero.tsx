import { plainOf } from '@/lib/rich-text';
import Link from 'next/link';
import { HeroPattern } from '@/components/SiteArt';
import { isIso } from '@/lib/admission';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import type { getInstitution } from '@/lib/tenant';
import './admission.css';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;

/** ভর্তির পাতাগুলোর ওপরের অংশ: পথনির্দেশ, শিরোনাম, দ্রুত লিংক আর গুরুত্বপূর্ণ তারিখ */
export function AdmissionHero({ inst, title, sub, crumb, facts = true }: { inst: Inst; title: string; sub?: string; crumb?: string; facts?: boolean }) {
  const s = inst.site;
  const b = instBase(inst.slug);
  const kind = inst.type === 'alia' || inst.type === 'qawmi' ? 'madrasa' : 'school';
  const items: [string, string, boolean?][] = [];
  if (s.admissionSession) items.push(['সেশন', bn(s.admissionSession)]);
  if (isIso(s.admissionStart)) items.push(['আবেদন শুরু', bnDate(s.admissionStart)]);
  if (s.admissionDeadline) items.push(['আবেদনের শেষ তারিখ', isIso(s.admissionDeadline) ? bnDate(s.admissionDeadline) : bn(s.admissionDeadline), true]);
  if (s.admissionTestDate) items.push(['ভর্তি পরীক্ষা', bn(s.admissionTestDate)]);
  if (s.admissionFeeNote) items.push(['আবেদন ফি', bn(plainOf(s.admissionFeeNote).split(/\r?\n/)[0])]);
  return (
    <>
      <section className="ad-hero">
        <HeroPattern kind={kind} />
        <div className="ws-in">
          <nav className="ad-crumb" aria-label="পথনির্দেশ">
            <Link href={b || '/'}>হোম</Link><span>›</span>
            {crumb ? <><Link href={`${b}/apply`}>ভর্তি</Link><span>›</span><span>{crumb}</span></> : <span>ভর্তি</span>}
          </nav>
          <h1>{title}</h1>
          {sub && <p>{sub}</p>}
          <div className="btns">
            <Link className="ws-btn gold" href={`${b}/apply#form`}>অনলাইনে আবেদন</Link>
            <Link className="ws-btn ghost" href={`${b}/apply/status`}>আবেদনের অবস্থা ও প্রবেশপত্র</Link>
            {s.admissionRules && <Link className="ws-btn ghost" href={`${b}/apply#rules`}>ভর্তির নিয়মাবলি</Link>}
          </div>
        </div>
      </section>
      {facts && items.length > 0 && (
        <div className="ws-in ad-facts">
          <div className="box">{items.map(([k, v, hot]) => <div key={k} className={hot ? 'hot' : undefined}><small>{k}</small><b>{v}</b></div>)}</div>
        </div>
      )}
    </>
  );
}
