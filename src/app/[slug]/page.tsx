import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, memberships, notices, students } from '@/db/schema';
import { HeroPattern, SiteArt } from '@/components/SiteArt';
import { SiteFrame } from '@/components/SiteFrame';
import { plainOf, richToText, sanitizeRich } from '@/lib/rich-text';
import '@/components/rich-text.css';
import { bn, bnDate, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { SHORT_MONTHS, mapSrc, palette, tickerItems, tickerSeconds } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { activeClasses, getConfig } from '@/lib/config';

export const revalidate = 300; // ৫ মিনিট ক্যাশ — নোটিশ বা সেটিংস বদলালে সাথে সাথে revalidatePath হয়

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const inst = await getInstitution((await params).slug);
  if (!inst) return {};
  const description = inst.site.heroSubtitle ?? inst.address ?? undefined;
  return {
    title: { absolute: inst.name }, description,
    openGraph: { title: inst.name, description, images: inst.logo?.url ? [inst.logo.url] : undefined, locale: 'bn_BD', type: 'website' },
  };
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export default async function PublicHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const T = term(inst.type, inst.site);
  const s = inst.site;
  const b = instBase(slug);
  const p = palette(s.color);
  const today = todayBD();
  const showResults = s.showResults !== false;
  const admissionOpen = s.admissionOpen !== false;

  const [list, [count], [teachers], exs, allCls] = await Promise.all([
    db.query.notices.findMany({
      where: and(eq(notices.institutionId, inst.id), eq(notices.isPublic, true)),
      orderBy: desc(notices.publishedOn), limit: 8, with: { attachment: true },
    }),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students)
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'))),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(memberships)
      .where(and(eq(memberships.institutionId, inst.id), eq(memberships.role, 'teacher'))),
    showResults ? db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.published, true)), orderBy: desc(exams.createdAt), limit: 5 }) : Promise.resolve([]),
    showResults ? db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }) : Promise.resolve([]),
  ]);
  const cls = activeClasses(allCls, getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না

  const yearly = s.yearlyResults ?? [];
  const passRate = s.stats?.passRate ?? yearly.at(-1)?.pct;
  const stats = [
    count.n > 0 && { v: bn(count.n.toLocaleString('en-IN')), l: 'শিক্ষার্থী' },
    (s.stats?.teachers ?? teachers.n) > 0 && { v: bn(s.stats?.teachers ?? teachers.n), l: 'শিক্ষক' },
    passRate != null && { v: `${bn(passRate)}%`, l: s.resultsLabel || 'পাসের হার' },
    s.stats?.hafez && { v: bn(s.stats.hafez), l: 'হাফেজ (এ পর্যন্ত)' },
    inst.established && { v: bn(new Date().getFullYear() - inst.established), l: 'বছরের পথচলা' },
  ].filter(Boolean) as { v: string; l: string }[];

  const services = [
    showResults && { href: `${b}/results`, t: 'ফলাফল দেখুন', d: 'রোল দিয়ে পরীক্ষার ফল', i: 'M4 4h16v16H4zM8 15l3-3 2 2 4-5' },
    { href: '/v', t: 'মার্কশিট যাচাই', d: 'QR স্ক্যান বা কোড দিয়ে', i: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3z' },
    { href: '/login', t: 'অভিভাবক পোর্টাল', d: 'হাজিরা, বকেয়া, ফল ও রসিদ', i: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
    { href: '/login', t: 'অনলাইনে ফি', d: 'বিকাশ / নগদে পাঠিয়ে TrxID দিন', i: 'M3 6h18v13H3zM3 10h18M7 15h4' },
    admissionOpen && { href: `${b}/apply`, t: 'ভর্তির আবেদন', d: 'অনলাইন ফর্ম', i: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5' },
    { href: `${b}/notices`, t: 'নোটিশ ও ডাউনলোড', d: 'বিজ্ঞপ্তি, রুটিন, ফর্ম', i: 'M12 3v12M7 10l5 5 5-5M4 21h16' },
  ].filter(Boolean) as { href: string; t: string; d: string; i: string }[];

  const events = (s.events ?? []).filter((e) => e.date >= today).sort((a, c) => a.date.localeCompare(c.date)).slice(0, 4);
  const programs = s.programs ?? [];
  const features = s.features ?? [];
  const gallery = s.gallery ?? [];
  const map = mapSrc(s.mapEmbed ?? '');
  const ymd = (d: string) => ({ day: bn(+d.slice(8, 10)), mon: SHORT_MONTHS[+d.slice(5, 7) - 1] });
  const kind = inst.type === 'alia' || inst.type === 'qawmi' ? 'madrasa' : 'school';

  const ticker = tickerItems(s, list, `${b}/notices`);
  return (
    <SiteFrame inst={inst} active="home">
      <div className="ws-home">
        {ticker.length > 0 && (
          <div className="ws-ticker" role="region" aria-label={s.tickerLabel || 'সর্বশেষ'}>
            <b>{s.tickerLabel || 'সর্বশেষ'}</b>
            <div className="track">
              <div className="run" style={{ animationDuration: `${tickerSeconds(ticker, s.tickerSpeed)}s` }}>
                {/* সাধারণ মার্কি: লেখা ডান কিনারা থেকে ঢুকে বাঁ দিক দিয়ে বেরিয়ে যায়, তারপর আবার ডান থেকে */}
                {ticker.map((n, i) => (n.href ? <Link key={i} href={n.href}>{n.text}</Link> : <span key={i}>{n.text}</span>))}
              </div>
            </div>
          </div>
        )}

        <section className="ws-hero">
          <HeroPattern kind={kind} />
          <div className="ws-in">
            <div className="txt">
              <span className="ws-badge"><i />{s.heroBadge || `${T.label}${inst.established ? ` · প্রতিষ্ঠিত ${bn(inst.established)}` : ''}`}</span>
              <h1>{s.heroTitle || inst.name}</h1>
              {s.heroSubtitle && <p>{s.heroSubtitle}</p>}
              <div className="btns">
                {admissionOpen && <Link className="ws-btn gold" href={`${b}/apply`}>ভর্তির আবেদন করুন →</Link>}
                {showResults && <Link className="ws-btn ghost" href={`${b}/results`}>ফলাফল দেখুন</Link>}
                {!admissionOpen && !showResults && <Link className="ws-btn gold" href={`${b}/contact`}>যোগাযোগ করুন</Link>}
              </div>
            </div>
            <SiteArt kind={kind} acc={p.acc} dark={p.dark} />
          </div>
        </section>

        {/* শুধু মোবাইলের অ্যাপ-চেহারায় (app-shell.css): বড় ভর্তি বোতাম + চারটি দ্রুত সেবা */}
        <div className="ws-mq">
          {admissionOpen && (
            <Link href={`${b}/apply`} className="adm">
              <span><Icon d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9 14h6M12 11v6" /></span>
              <span><b>অনলাইনে ভর্তি আবেদন</b><small>ফরম পূরণ করে প্রবেশপত্র ডাউনলোড</small></span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          )}
          <div className="q">
            {services.filter((x) => x.href !== `${b}/apply` && x.href !== `${b}/notices`).slice(0, 4).map((x, i) => (
              <Link key={x.t} href={x.href}>
                <span style={{ background: ['#e3efe9', '#e6ecfb', '#f3e8f7', '#fdf1d8'][i], color: ['#0f5b45', '#2346b8', '#7a2e8f', '#7a4f00'][i] }}><Icon d={x.i} /></span>
                {x.t.replace(' দেখুন', '')}
              </Link>
            ))}
          </div>
        </div>

        {stats.length > 0 && (
          <section className="ws-in ws-stats" aria-label="সংখ্যায় প্রতিষ্ঠান">
            <div className="box">{stats.map((x) => <div key={x.l}><b>{x.v}</b><span>{x.l}</span></div>)}</div>
          </section>
        )}

        <section className="ws-in ws-sec ws-svcs" style={{ paddingBottom: 24 }}>
          <h2 className="ws-h2">এক ক্লিকে অনলাইন সেবা</h2>
          <p className="ws-lead">অফিসে না এসেই — যেকোনো সময়, মোবাইল থেকে</p>
          <div className="ws-grid" style={{ ['--min' as string]: '170px' }}>
            {services.map((x) => (
              <Link key={x.t} href={x.href} className="ws-card ws-svc"><Icon d={x.i} /><b>{x.t}</b><span>{x.d}</span></Link>
            ))}
          </div>
        </section>

        <section id="about" className="ws-in ws-sec">
          <div className="ws-msg2">
            <div className="ws-msg-main">
              <div className="ws-eyebrow">{T.head}-এর বাণী</div>
              {s.headMessageHtml ? (
                <div className="ws-rich-wrap">
                  {/* লম্বা বাণী হলে প্রথমে অংশ দেখায়, "পুরো বাণী পড়ুন" চাপলে সবটা */}
                  {richToText(s.headMessageHtml).length > 900 && <input type="checkbox" id="hm-more" className="ws-more-t" aria-hidden="true" tabIndex={-1} />}
                  <div className={`rich ws-rich${richToText(s.headMessageHtml).length > 900 ? ' clamp' : ''}`} dangerouslySetInnerHTML={{ __html: sanitizeRich(s.headMessageHtml) }} />
                  {richToText(s.headMessageHtml).length > 900 && <label htmlFor="hm-more" className="ws-more">পুরো বাণী পড়ুন ↓</label>}
                </div>
              ) : s.headMessage ? (
                <>
                  <h2 className="ws-quote">“{s.headMessage.split(/(?<=[।!?])\s|\n/)[0]}”</h2>
                  <p className="ws-body">{s.headMessage.split(/(?<=[।!?])\s|\n/).slice(1).join(' ').trim()}</p>
                </>
              ) : <h2 className="ws-quote">{inst.name}-এ আপনাকে স্বাগতম</h2>}
            </div>
            {/* ডান পাশে প্রধানের পরিচয় — ছবি থাকলে ছবি, না থাকলে নামের আদ্যক্ষর */}
            <aside className="ws-head-card">
              {s.headPhotoUrl
                ? <div className="ph"><img src={s.headPhotoUrl} alt={inst.headName ?? T.head} /></div>
                : <div className="av" aria-hidden="true">{(inst.headName ?? inst.name).trim()[0]}</div>}
              <div className="who">
                {inst.headName && <b>{inst.headName}</b>}
                <span>{T.head}</span>
                <small>{inst.name}</small>
              </div>
              {s.values?.length ? (
                <ul className="vals">{s.values.map((v) => <li key={v.title}><b>{v.title}</b><span>{v.text}</span></li>)}</ul>
              ) : null}
              <div className="acts">
                {s.admissionOpen !== false && <Link className="ws-btn acc" href={`${b}/apply`}>ভর্তির আবেদন</Link>}
                <Link className="ws-btn line" href={`${b}/contact`}>যোগাযোগ</Link>
              </div>
            </aside>
          </div>
        </section>

        <section id="notices" className="ws-sand ws-sec">
          <div className="ws-in ws-two">
            <div className="ws-panel">
              <div className="ws-row"><h2 className="ws-h2" style={{ fontSize: 28 }}>নোটিশ বোর্ড</h2><Link href={`${b}/notices`}>সব নোটিশ →</Link></div>
              {list.length ? list.slice(0, 4).map((n) => {
                const d = ymd(n.publishedOn);
                return (
                  <Link key={n.id} href={n.attachment ? `${b}/docs/${n.attachment.id}` : `${b}/notices`} className="ws-notice">
                    <span className="ws-date"><b>{d.day}</b><span>{d.mon}</span></span>
                    <span><b>{n.title}</b>{(n.body || n.attachment) && <small>{n.body ? plainOf(n.body).replace(/\s+/g, ' ').slice(0, 90) + (plainOf(n.body).length > 90 ? '…' : '') : ''}{n.attachment ? `${n.body ? ' · ' : ''}PDF` : ''}</small>}</span>
                  </Link>
                );
              }) : <p style={{ color: 'var(--mute)' }}>এখনো কোনো নোটিশ নেই।</p>}
            </div>
            <div style={{ display: 'grid', gap: 20 }}>
              {events.length > 0 && (
                <div className="ws-events">
                  <h2 className="ws-h2" style={{ fontSize: 28, marginBottom: 10 }}>আসন্ন অনুষ্ঠান</h2>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {events.map((e) => { const d = ymd(e.date); return <li key={e.date + e.title}><span className="d">{d.day} {d.mon}</span><span>{e.title}</span></li>; })}
                  </ul>
                </div>
              )}
              <div className="ws-panel" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 220px' }}><b style={{ fontSize: 18, display: 'block' }}>রুটিন, সিলেবাস ও ফর্ম</b><span style={{ fontSize: 14, color: 'var(--mute)' }}>নোটিশের সাথে দেওয়া সব PDF এক জায়গায়</span></div>
                <Link className="ws-btn line" href={`${b}/notices`}>ডাউনলোড</Link>
              </div>
            </div>
          </div>
        </section>

        {programs.length > 0 && (
          <section id="programs" className="ws-in ws-sec" style={{ paddingBottom: 24 }}>
            <h2 className="ws-h2">আমাদের একাডেমিক বিভাগ</h2>
            <p className="ws-lead">প্রতিটি বিভাগে অভিজ্ঞ শিক্ষক আর নিয়মিত মূল্যায়ন</p>
            <div className="ws-grid" style={{ ['--min' as string]: '250px' }}>
              {programs.map((x, i) => (
                <div key={x.name} className={`ws-card ws-prog${i === programs.length - 1 && programs.length > 2 ? ' dark' : ''}`}>
                  <div><small>{x.level}</small><h3>{x.name}</h3>{x.text && <p>{x.text}</p>}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {showResults && (yearly.length > 0 || exs.length > 0) && (
          <section id="results" className="ws-in ws-sec">
            <div className="ws-card ws-res">
              <div>
                <div className="ws-eyebrow">ফলাফল</div>
                <h2 className="ws-h2" style={{ fontSize: 'clamp(26px, 3vw, 34px)', marginBottom: 12 }}>{s.resultsHeadline || 'অনলাইনে ফলাফল দেখুন'}</h2>
                <p style={{ color: '#4a5650', margin: '0 0 20px' }}>মার্কশিটের QR কোড স্ক্যান করে যে কেউ যাচাই করতে পারেন — ফলাফল আসল কিনা।</p>
                {exs.length > 0 ? (
                  <form className="ws-form" action={`${b}/results`}>
                    {exs.length > 1
                      ? <label>পরীক্ষা<select name="ex">{exs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                      : <input type="hidden" name="ex" value={exs[0].id} />}
                    <label>{T.program}<select name="c">{cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                    <label>রোল নম্বর<input name="roll" inputMode="numeric" required placeholder="যেমন ১২" /></label>
                    <button className="ws-btn acc">ফল দেখুন</button>
                  </form>
                ) : <p style={{ color: 'var(--mute)' }}>এখনো কোনো পরীক্ষার ফল প্রকাশিত হয়নি।</p>}
              </div>
              {yearly.length > 0 && (
                <div className="bars">
                  <b>{s.resultsLabel || 'পাসের হার'} (বছরভিত্তিক)</b>
                  {yearly.map((y) => (
                    <div key={y.year} className="ws-bar">
                      <span style={{ fontWeight: 600 }}>{bn(y.year)}</span>
                      <span className="t"><i style={{ width: `${Math.min(100, y.pct)}%` }} /></span>
                      <b>{bn(y.pct)}%</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {features.length > 0 && (
          <section className="ws-why ws-sec">
            <div className="ws-in">
              <h2 className="ws-h2">কেন {inst.name}</h2>
              <p className="ws-lead">সন্তানের পড়াশোনা, নিরাপত্তা আর নৈতিকতা — তিনটিতেই সমান যত্ন</p>
              <div className="ws-grid" style={{ ['--min' as string]: '250px' }}>
                {features.map((f) => <div key={f.title} className="ws-feat"><b>{f.title}</b><span>{f.text}</span></div>)}
              </div>
            </div>
          </section>
        )}

        {gallery.length > 0 && (
          <section id="gallery" className="ws-in ws-sec" style={{ paddingBottom: 24 }}>
            <h2 className="ws-h2" style={{ marginBottom: 20 }}>ক্যাম্পাসের ছবি</h2>
            <div className="ws-grid ws-gal" style={{ ['--min' as string]: '220px' }}>
              {gallery.map((g) => (
                <figure key={g.fileId}><img src={g.url} alt={g.caption || inst.name} loading="lazy" />{g.caption && <figcaption>{g.caption}</figcaption>}</figure>
              ))}
            </div>
          </section>
        )}

        {admissionOpen && (
          <section id="admission" className="ws-in ws-sec">
            <div className="ws-adm">
              <div>
                {s.admissionSession && <div style={{ fontWeight: 700 }}>{s.admissionSession}</div>}
                <h2>ভর্তি চলছে</h2>
                <p style={{ margin: '0 0 20px', fontSize: 17 }}>
                  অনলাইনে আবেদন করুন, পরের ধাপ মোবাইলে জানিয়ে দেওয়া হবে।{s.admissionDeadline ? ` আবেদনের শেষ তারিখ ${/^\d{4}-\d{2}-\d{2}$/.test(s.admissionDeadline) ? bnDate(s.admissionDeadline) : s.admissionDeadline}।` : ''}
                </p>
                <div className="btns">
                  <Link className="ws-btn dark" href={`${b}/apply`}>অনলাইনে আবেদন →</Link>
                  <Link className="ws-btn line" href={`${b}/notices`}>ভর্তি বিজ্ঞপ্তি</Link>
                </div>
              </div>
              <div style={{ display: 'grid', gap: 12 }}>
                <div className="ws-step"><b>১</b><span><b>অনলাইনে ফর্ম পূরণ</b> — শিক্ষার্থী ও অভিভাবকের তথ্য</span></div>
                <div className="ws-step"><b>২</b><span><b>যাচাই ও সাক্ষাৎকার</b> — তারিখ জানিয়ে দেওয়া হবে</span></div>
                <div className="ws-step"><b>৩</b><span><b>ফি জমা ও ভর্তি নিশ্চিত</b> — বিকাশ / নগদেও</span></div>
              </div>
            </div>
          </section>
        )}

        <section id="contact" className="ws-sand ws-sec">
          <div className="ws-in ws-two" style={{ alignItems: 'stretch' }}>
            <div>
              <h2 className="ws-h2" style={{ marginBottom: 18 }}>যোগাযোগ করুন</h2>
              <div className="ws-contact">
                {inst.address && <div><b>ঠিকানা</b>{inst.address}</div>}
                {inst.phone && <div><b>ফোন</b><a href={`tel:${inst.phone}`}>{bn(inst.phone)}</a></div>}
                {inst.email && <div><b>ইমেইল</b><a href={`mailto:${inst.email}`}>{inst.email}</a></div>}
                <div><b>অফিস সময়</b><span style={{ whiteSpace: 'pre-line' }}>{s.officeHours || 'শনি – বৃহস্পতিবার, সকাল ৮টা – বিকাল ৪টা\nশুক্রবার বন্ধ'}</span></div>
              </div>
            </div>
            {map
              ? <iframe className="ws-map" src={map} title={`${inst.name}-এর ম্যাপ`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
              : <div className="ws-map" style={{ display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
                <Link className="ws-btn acc" href={`${b}/contact`}>যোগাযোগের পাতা</Link>
              </div>}
          </div>
        </section>
      </div>
    </SiteFrame>
  );
}
