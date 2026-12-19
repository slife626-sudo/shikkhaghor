import { publicMeta } from '@/lib/seo';
import { plainOf } from '@/lib/rich-text';
import { RichView } from '@/components/RichView';
import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { notices } from '@/db/schema';
import { SiteFrame } from '@/components/SiteFrame';
import { Icon, SitePageHero } from '@/components/SitePageHero';
import { bn, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { SHORT_MONTHS } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return { title: 'নোটিশ বোর্ড' };
  return publicMeta(inst, slug, { path: '/notices', title: 'নোটিশ বোর্ড', description: 'সর্বশেষ নোটিশ ও ঘোষণা — ' + inst.name });
}
export const revalidate = 300;

const SHORT = 240;

export default async function PublicNotices({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; y?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const b = `${instBase(slug)}/notices`;
  const q = (sp.q ?? '').trim().slice(0, 60);
  const y = /^\d{4}$/.test(sp.y ?? '') ? sp.y! : '';

  const where: SQL[] = [eq(notices.institutionId, inst.id), eq(notices.isPublic, true)];
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
    where.push(or(ilike(notices.title, like), ilike(notices.body, like))!);
  }
  if (y) where.push(sql`extract(year from ${notices.publishedOn}) = ${Number(y)}`);
  const [list, years] = await Promise.all([
    db.query.notices.findMany({ where: and(...where), orderBy: [desc(notices.publishedOn), desc(notices.createdAt)], limit: 60, with: { attachment: true } }),
    db.select({ y: sql<number>`extract(year from ${notices.publishedOn})::int`.mapWith(Number) }).from(notices)
      .where(and(eq(notices.institutionId, inst.id), eq(notices.isPublic, true)))
      .groupBy(sql`1`).orderBy(sql`1 desc`).limit(8),
  ]);
  // সাত দিনের মধ্যের নোটিশ "নতুন"
  const today = todayBD();
  const weekAgo = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  const link = (patch: { q?: string; y?: string }) => {
    const u = new URLSearchParams();
    const v = { q, y, ...patch };
    if (v.q) u.set('q', v.q);
    if (v.y) u.set('y', v.y);
    const s = u.toString();
    return s ? `${b}?${s}` : b;
  };

  return (
    <SiteFrame inst={inst} active="notices">
      <SitePageHero inst={inst} crumb="নোটিশ" title="নোটিশ বোর্ড" sub={`${inst.name}-এর সর্বশেষ বিজ্ঞপ্তি, পরীক্ষার সময়সূচি, ছুটি ও গুরুত্বপূর্ণ ঘোষণা।`} />
      <div className="ws-in sp-body">
        <form className="sp-card sp-tools" action={b}>
          <label className="sp-search">
            <Icon name="search" />
            <input name="q" defaultValue={q} placeholder="নোটিশ খুঁজুন — যেমন পরীক্ষা, ছুটি, ভর্তি" aria-label="নোটিশ খুঁজুন" />
          </label>
          {y && <input type="hidden" name="y" value={y} />}
          {years.length > 1 && (
            <div className="sp-chips" aria-label="বছর">
              <Link href={link({ y: '' })} className={!y ? 'on' : undefined}>সব</Link>
              {years.map((x) => <Link key={x.y} href={link({ y: String(x.y) })} className={y === String(x.y) ? 'on' : undefined}>{bn(x.y)}</Link>)}
            </div>
          )}
        </form>

        <p className="sp-count">
          {q || y ? <>{bn(list.length)}টি নোটিশ পাওয়া গেছে{q && <> “{q}” খুঁজে</>}{y && <> · {bn(y)} সাল</>} · <Link href={b}>সব নোটিশ</Link></> : <>মোট {bn(list.length)}টি নোটিশ{list.length === 60 ? ' (সর্বশেষ ৬০টি)' : ''}</>}
        </p>

        <div className="sp-notices">
          {list.map((n, i) => {
            const [yy, mm, dd] = n.publishedOn.split('-');
            const isNew = n.publishedOn >= weekAgo;
            const plain = plainOf(n.body);
            const long = plain.length > SHORT;
            return (
              <article key={n.id} className={`sp-card sp-notice${i === 0 && isNew && !q && !y ? ' pinned' : ''}`}>
                <div className="sp-date" aria-label="প্রকাশের তারিখ">
                  <b>{bn(Number(dd))}</b><span>{SHORT_MONTHS[Number(mm) - 1]}</span><small>{bn(yy)}</small>
                </div>
                <div>
                  <h2>{n.title}{isNew && <span className="sp-badge">নতুন</span>}{n.attachment && <span className="sp-badge gold">PDF</span>}</h2>
                  {n.body && (long ? (
                    <>
                      <p className="sp-excerpt short">{plain.slice(0, SHORT).trimEnd()}…</p>
                      <details>
                        <summary>পুরো নোটিশ পড়ুন ↓</summary>
                        <RichView className="sp-full" value={n.body} />
                      </details>
                    </>
                  ) : <RichView className="sp-excerpt" value={n.body} />)}
                  {n.attachment && (
                    <div className="acts">
                      <Link className="sp-pill acc" href={`${instBase(slug)}/docs/${n.attachment.id}`}><Icon name="file" />সংযুক্ত PDF দেখুন</Link>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {!list.length && (
          <div className="sp-card sp-empty">
            <Icon name="bell" />
            <b>{q || y ? 'কোনো নোটিশ মেলেনি' : 'এখনো কোনো নোটিশ নেই'}</b>
            {q || y ? <>অন্য শব্দ দিয়ে খুঁজুন বা <Link href={b}>সব নোটিশ দেখুন</Link>।</> : 'নতুন নোটিশ প্রকাশিত হলে এখানে দেখা যাবে।'}
          </div>
        )}
      </div>
    </SiteFrame>
  );
}
