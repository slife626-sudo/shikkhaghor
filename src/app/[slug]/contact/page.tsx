import { publicMeta } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Icon, SitePageHero } from '@/components/SitePageHero';
import { getConfig } from '@/lib/config';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { httpsUrl, mapSrc } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { FEEDBACK_CATS } from '@/lib/feedback';
import { submitWebFeedback } from './actions';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return { title: 'যোগাযোগ' };
  return publicMeta(inst, slug, { path: '/contact', title: 'যোগাযোগ', description: 'ঠিকানা, ফোন ও যোগাযোগের তথ্য — ' + inst.name });
}
export const revalidate = 3600;

export default async function Contact({ params }: { params: Promise<{ slug: string }> }) {
  const inst = await getInstitution((await params).slug);
  if (!inst || inst.status === 'suspended') notFound();
  const s = inst.site;
  const b = instBase(inst.slug);
  const T = term(inst.type, inst.site);
  const map = mapSrc(s.mapEmbed ?? '');
  const directions = inst.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${inst.name}, ${inst.address}`)}` : '';
  const fb = httpsUrl(s.facebook ?? ''), yt = httpsUrl(s.youtube ?? '');
  const cfg = getConfig(s, inst.type);
  const tel = inst.phone?.replace(/[^\d+]/g, '');
  const links: [string, string][] = [
    ...(cfg.modules.admissions && s.admissionOpen !== false ? [[`${b}/apply`, 'ভর্তির আবেদন'] as [string, string]] : []),
    ...(cfg.modules.notices ? [[`${b}/notices`, 'নোটিশ বোর্ড'] as [string, string]] : []),
    ...(s.showResults !== false ? [[`${b}/results`, 'ফলাফল দেখুন'] as [string, string]] : []),
    [`${b}/portal`, 'অভিভাবক পোর্টাল'],
  ];

  return (
    <SiteFrame inst={inst} active="contact">
      <SitePageHero inst={inst} crumb="যোগাযোগ" title="যোগাযোগ করুন" sub="ভর্তি, ফলাফল বা যেকোনো প্রয়োজনে ফোন করুন, ইমেইল করুন অথবা সরাসরি চলে আসুন।" />
      <div className="ws-in sp-body">
        <div className="sp-cards">
          {inst.address && (
            <a className="sp-card sp-info" href={directions || undefined} target="_blank" rel="noreferrer">
              <span className="sp-ic"><Icon name="pin" /></span>
              <small>ঠিকানা</small><b>{inst.address}</b>
              <span className="go">দিকনির্দেশনা দেখুন →</span>
            </a>
          )}
          {inst.phone && (
            <a className="sp-card sp-info" href={`tel:${tel}`}>
              <span className="sp-ic"><Icon name="phone" /></span>
              <small>ফোন</small><b>{bn(inst.phone)}</b>
              <span className="go">কল করুন →</span>
            </a>
          )}
          {inst.email && (
            <a className="sp-card sp-info" href={`mailto:${inst.email}`}>
              <span className="sp-ic"><Icon name="mail" /></span>
              <small>ইমেইল</small><b>{inst.email}</b>
              <span className="go">ইমেইল লিখুন →</span>
            </a>
          )}
          <div className="sp-card sp-info">
            <span className="sp-ic"><Icon name="clock" /></span>
            <small>অফিস সময়</small>
            <b style={{ whiteSpace: 'pre-line', fontSize: 16 }}>{s.officeHours || 'শনি – বৃহস্পতিবার, সকাল ৮টা – বিকাল ৪টা\nশুক্রবার বন্ধ'}</b>
          </div>
        </div>

        <div className="sp-contact">
          <div className="sp-card sp-map">
            {map ? (
              <iframe src={map} title={`${inst.name}-এর ম্যাপ`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            ) : (
              <div className="sp-empty">
                <Icon name="map" />
                <b>{inst.name}</b>
                {inst.address}
                {directions && <p style={{ marginTop: 14 }}><a className="ws-btn line" href={directions} target="_blank" rel="noreferrer">Google ম্যাপে দেখুন</a></p>}
              </div>
            )}
          </div>

          <aside className="sp-card sp-side">
            {inst.headName && (
              <div className="sp-head">
                <div className="sp-av" aria-hidden="true">{inst.headName.trim()[0]}</div>
                <div><b>{inst.headName}</b><small>{T.head}</small></div>
              </div>
            )}
            <div>
              <h3>প্রতিষ্ঠানের তথ্য</h3>
              <p className="sp-hours">
                {inst.nameEn && <>{inst.nameEn}<br /></>}
                {inst.eiin && <>EIIN: {bn(inst.eiin)}<br /></>}
                {inst.established && <>প্রতিষ্ঠা: {bn(inst.established)} সাল</>}
              </p>
            </div>
            <div>
              <h3>দ্রুত লিংক</h3>
              <div className="sp-links">{links.map(([h, t]) => <Link key={h} href={h}>{t}<span aria-hidden>→</span></Link>)}</div>
            </div>
            {(fb || yt) && (
              <div>
                <h3>আমাদের অনুসরণ করুন</h3>
                <div className="sp-social">
                  {fb && <a className="sp-pill" href={fb} target="_blank" rel="noreferrer">Facebook</a>}
                  {yt && <a className="sp-pill" href={yt} target="_blank" rel="noreferrer">YouTube</a>}
                </div>
              </div>
            )}
          </aside>
        </div>

        {cfg.modules.feedback && cfg.feedback.publicForm && (
          <form id="message" className="sp-card sp-form" action={submitWebFeedback.bind(null, inst.slug)}>
            <h3>আমাদের লিখুন</h3>
            <p className="sp-hours">প্রশ্ন, পরামর্শ বা অভিযোগ — সরাসরি কর্তৃপক্ষের কাছে যাবে। অভিভাবক হলে <Link href={`${b}/portal/feedback`}>পোর্টাল থেকে</Link> লিখলে উত্তরও সেখানে দেখতে পাবেন।</p>
            <div className="sp-fg">
              <label>আপনার নাম<input name="name" required maxLength={80} autoComplete="name" /></label>
              <label>মোবাইল নম্বর<input name="phone" required inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" /></label>
              <label>বিষয়<select name="category" defaultValue="other">{FEEDBACK_CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
            </div>
            <label>বার্তা<textarea name="message" rows={5} required minLength={10} maxLength={2000} /></label>
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1 }} />
            <button className="ws-btn acc">পাঠান</button>
          </form>
        )}
      </div>
    </SiteFrame>
  );
}
