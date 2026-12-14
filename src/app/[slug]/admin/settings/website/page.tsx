import Link from 'next/link';
import { ImageUpload } from '@/components/ImageUpload';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { suggestions } from '@/lib/site';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { addGalleryPhoto, moveGalleryPhoto, removeGalleryPhoto, saveWebsite } from './actions';

export const metadata = { title: 'ওয়েবসাইটের বিষয়বস্তু' };

const lines = <T,>(xs: T[] | undefined, f: (x: T) => string) => (xs ?? []).map(f).join('\n');
const ta = { width: '100%', fontFamily: 'inherit' } as const;

/** পাবলিক ওয়েবসাইটের হোম পেইজের অংশগুলো — যে অংশ খালি, সেটা সাইটে দেখায় না */
export default async function WebsiteContent({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const s = inst.site;
  const T = term(inst.type, inst.site);
  const ex = suggestions(inst.type);
  const site = instBase(slug) || '/';

  return (
    <>
      <PageHead title="ওয়েবসাইটের বিষয়বস্তু" sub="হোম পেইজের অংশগুলো — খালি রাখা অংশ সাইটে দেখাবে না">
        <Link className="btn" href={`${instBase(slug)}/admin/settings`}>← সাধারণ সেটিংস</Link>
        <a className="btn p" href={site} target="_blank" rel="noopener">ওয়েবসাইট দেখুন ↗</a>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <p className="sm mute">
          নাম, ঠিকানা, ফোন, লোগো, থিমের রং, প্রধান শিরোনাম, {T.head}-এর বাণী আর ভর্তি/ফলাফল চালু-বন্ধ আছে <Link href={`${instBase(slug)}/admin/settings`}>সাধারণ সেটিংসে</Link>।
          শিক্ষার্থীর সংখ্যা, নোটিশ আর প্রকাশিত পরীক্ষা সফটওয়্যার থেকে নিজে থেকেই আসে।
        </p>

        <form action={saveWebsite.bind(null, slug)} className="card" style={{ display: 'grid', gap: 22 }}>
          <section>
            <h2>চলমান শিরোনাম (হোম পেইজের ওপরে "সর্বশেষ")</h2>
            <div className="fg">
              <label>অবস্থা<select name="tickerOn" defaultValue={s.tickerOn === false ? 'off' : 'on'}><option value="on">চালু</option><option value="off">বন্ধ</option></select></label>
              <label>কী দেখাবে<select name="tickerSource" defaultValue={s.tickerSource ?? 'notices'}>
                <option value="notices">সর্বশেষ নোটিশের শিরোনাম (নিজে থেকে)</option>
                <option value="custom">নিচে লেখা নিজের লাইন</option>
                <option value="both">দুটোই — আগে নিজের লাইন, তারপর নোটিশ</option>
              </select></label>
              <label>বাঁ পাশের লেবেল<input name="tickerLabel" defaultValue={s.tickerLabel ?? ''} placeholder="সর্বশেষ" maxLength={20} /></label>
              <label>গতি<select name="tickerSpeed" defaultValue={s.tickerSpeed ?? 'normal'}><option value="slow">ধীরে</option><option value="normal">স্বাভাবিক</option><option value="fast">দ্রুত</option></select></label>
            </div>
            <label className="lb" style={{ marginTop: 10, display: 'grid', gap: 6 }}>নিজের লাইন — প্রতি লাইনে একটি; লিংক দিতে চাইলে শেষে "| লিংক"
              <textarea name="tickerLines" rows={4} defaultValue={s.tickerLines ?? ''} placeholder={'২০২৭ শিক্ষাবর্ষে ভর্তি চলছে | /apply\n১৬ ডিসেম্বর বিজয় দিবসে প্রতিষ্ঠান বন্ধ থাকবে'} />
            </label>
            <p className="sm mute" style={{ margin: 0 }}>নোটিশ বেছে নিলে শুধু “ওয়েবসাইটেও প্রকাশ করুন” টিক দেওয়া নোটিশ দেখায় — একটাও না থাকলে শিরোনামের পট্টিটা লুকিয়ে থাকে।</p>
          </section>

          <section>
            <h2>হিরো ও সংখ্যা</h2>
            <div className="fg">
              <label>শিরোনামের ওপরের ছোট লাইন<input name="heroBadge" defaultValue={s.heroBadge ?? ''} placeholder={`যেমন সরকার স্বীকৃত · ${T.label}`} /></label>
              <label>শিক্ষক (ফাঁকা = লগইন থাকা শিক্ষকের সংখ্যা)<input name="teachers" inputMode="numeric" defaultValue={s.stats?.teachers ?? ''} /></label>
              <label>পাসের হার % (ফাঁকা = নিচের সর্বশেষ বছর)<input name="passRate" inputMode="decimal" defaultValue={s.stats?.passRate ?? ''} /></label>
              {(inst.type === 'alia' || inst.type === 'qawmi') && <label>হাফেজ (এ পর্যন্ত)<input name="hafez" inputMode="numeric" defaultValue={s.stats?.hafez ?? ''} /></label>}
            </div>
          </section>

          <section>
            <h2>{T.head}-এর ছবি ও মূল কথা</h2>
            <div className="g2">
              <div>
                <ImageUpload slug={slug} institutionId={inst.id} name="headPhotoFileId" label={`${T.head}-এর ছবি (চারকোনা বা খাড়া ছবি ভালো দেখায়)`} initialUrl={s.headPhotoUrl} />
                {s.headPhotoUrl && <label className="sm" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}><input type="checkbox" name="removeHeadPhoto" style={{ width: 20, minHeight: 20 }} /> ছবি সরিয়ে দিন</label>}
              </div>
              <label className="lb">লক্ষ্য / পদ্ধতি / মূল্যবোধ (প্রতি লাইনে: শিরোনাম | এক লাইনের কথা, সর্বোচ্চ ৪টা)
                <textarea name="values" rows={4} style={ta} defaultValue={lines(s.values, (v) => `${v.title} | ${v.text}`)} placeholder={lines(ex.values, (v) => `${v.title} | ${v.text}`)} />
              </label>
            </div>
            <p className="sm mute">{T.head}-এর বাণীর প্রথম বাক্য বড় করে উদ্ধৃতি হিসেবে দেখায়, বাকিটা নিচে।</p>
          </section>

          <section>
            <h2>একাডেমিক বিভাগ</h2>
            <label className="lb">প্রতি লাইনে: বিভাগের নাম | শ্রেণি বা স্তর | এক-দুই বাক্যের বর্ণনা (সর্বোচ্চ ৮টা)
              <textarea name="programs" rows={5} style={ta} defaultValue={lines(s.programs, (x) => `${x.name} | ${x.level} | ${x.text}`)} placeholder={lines(ex.programs, (x) => `${x.name} | ${x.level} | ${x.text}`)} />
            </label>
          </section>

          <section>
            <h2>কেন আমাদের প্রতিষ্ঠান (সুবিধাসমূহ)</h2>
            <label className="lb">প্রতি লাইনে: সুবিধা | ছোট বর্ণনা (সর্বোচ্চ ৯টা) — শুধু যা সত্যিই আছে
              <textarea name="features" rows={5} style={ta} defaultValue={lines(s.features, (x) => `${x.title} | ${x.text}`)} placeholder={lines(ex.features, (x) => `${x.title} | ${x.text}`)} />
            </label>
          </section>

          <section className="g2">
            <label className="lb">আসন্ন অনুষ্ঠান (প্রতি লাইনে: তারিখ | অনুষ্ঠান) — তারিখ পেরোলে নিজে থেকে সরে যায়
              <textarea name="events" rows={5} style={ta} defaultValue={lines(s.events, (x) => `${x.date} | ${x.title}`)} placeholder={'2026-12-16 | বিজয় দিবস উদযাপন\n05/01/2027 | নতুন শিক্ষাবর্ষের ক্লাস শুরু'} />
            </label>
            <div style={{ display: 'grid', gap: 10 }}>
              <label className="lb">পাবলিক পরীক্ষার পাসের হার (প্রতি লাইনে: সাল হার)
                <textarea name="yearly" rows={4} style={ta} defaultValue={lines(s.yearlyResults, (x) => `${x.year} ${x.pct}`)} placeholder={'2024 96\n2025 97\n2026 98'} />
              </label>
              <label className="lb">কোন পরীক্ষার হার<input name="resultsLabel" defaultValue={s.resultsLabel ?? ''} placeholder={inst.type === 'alia' ? 'দাখিল পাসের হার' : 'এসএসসি পাসের হার'} /></label>
              <label className="lb">ফলাফল অংশের শিরোনাম<input name="resultsHeadline" defaultValue={s.resultsHeadline ?? ''} placeholder="যেমন টানা ৫ বছর ৯৫%-এর বেশি পাস" /></label>
            </div>
          </section>

          <section>
            <h2>ভর্তি, ম্যাপ ও সামাজিক মাধ্যম</h2>
            <div className="fg">
              <label>ভর্তির শিক্ষাবর্ষ<input name="admissionSession" defaultValue={s.admissionSession ?? ''} placeholder="যেমন ২০২৭ শিক্ষাবর্ষ" /></label>
              <label>আবেদনের শেষ তারিখ<input name="admissionDeadline" defaultValue={s.admissionDeadline ?? ''} placeholder="যেমন ৩১ জানুয়ারি" /></label>
              <label>ফেসবুক পেজের লিংক<input name="facebook" defaultValue={s.facebook ?? ''} placeholder="https://facebook.com/…" /></label>
              <label>ইউটিউব চ্যানেলের লিংক<input name="youtube" defaultValue={s.youtube ?? ''} placeholder="https://youtube.com/…" /></label>
            </div>
            <label className="lb" style={{ marginTop: 12 }}>Google Maps-এর embed লিংক
              <textarea name="mapEmbed" rows={2} style={ta} defaultValue={s.mapEmbed ?? ''} placeholder="Google Maps → প্রতিষ্ঠান খুঁজুন → Share → Embed a map → Copy HTML — পুরোটা এখানে পেস্ট করুন" />
            </label>
          </section>
          <div className="actions" style={{ marginTop: 0 }}><SubmitButton>সব সেভ করুন</SubmitButton></div>
        </form>

        <div className="card">
          <h2>ক্যাম্পাসের ছবি ({bn((s.gallery ?? []).length)}/১২)</h2>
          {(s.gallery ?? []).length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))', gap: 12, marginBottom: 16 }}>
              {(s.gallery ?? []).map((g, i, all) => (
                <figure key={g.fileId} style={{ margin: 0, border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: 'var(--card)' }}>
                  <img src={g.url} alt={g.caption} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block' }} />
                  <figcaption style={{ padding: 8, display: 'grid', gap: 6 }}>
                    <span className="sm">{g.caption || '—'}</span>
                    <span style={{ display: 'flex', gap: 6 }}>
                      {i > 0 && <form action={moveGalleryPhoto.bind(null, slug, g.fileId, -1)}><button className="btn s" aria-label="আগে নিন">←</button></form>}
                      {i < all.length - 1 && <form action={moveGalleryPhoto.bind(null, slug, g.fileId, 1)}><button className="btn s" aria-label="পরে নিন">→</button></form>}
                      <form action={removeGalleryPhoto.bind(null, slug, g.fileId)} style={{ marginLeft: 'auto' }}><button className="btn s d">সরান</button></form>
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : <p className="sm mute">এখনো কোনো ছবি নেই — ছবি না থাকলে সাইটে গ্যালারি অংশ দেখায় না।</p>}
          {(s.gallery ?? []).length < 12 && (
            <form action={addGalleryPhoto.bind(null, slug)} className="row" style={{ alignItems: 'end' }}>
              <ImageUpload slug={slug} institutionId={inst.id} name="fileId" label="নতুন ছবি" />
              <label className="lb">ছবির ক্যাপশন<input name="caption" maxLength={60} placeholder="যেমন বার্ষিক ক্রীড়া প্রতিযোগিতা ২০২৬" /></label>
              <SubmitButton>গ্যালারিতে যোগ করুন</SubmitButton>
            </form>
          )}
        </div>
      </main>
    </>
  );
}
