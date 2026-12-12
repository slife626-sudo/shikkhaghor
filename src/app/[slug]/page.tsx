import { and, desc, eq, sql } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { notices, students } from '@/db/schema';
import { SiteFrame } from '@/components/SiteFrame';
import { bn, bnDate } from '@/lib/format';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { instBase } from '@/lib/paths';

export const revalidate = 300; // ৫ মিনিট ক্যাশ — নোটিশ দিলে সাথে সাথে revalidatePath হয়

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const inst = await getInstitution((await params).slug);
  return inst ? { title: { absolute: inst.name }, description: inst.site.heroSubtitle ?? inst.address ?? undefined } : {};
}

export default async function PublicHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const T = term(inst.type);
  const [list, [count]] = await Promise.all([
    db.query.notices.findMany({
      where: and(eq(notices.institutionId, inst.id), eq(notices.isPublic, true)),
      orderBy: desc(notices.publishedOn), limit: 8, with: { attachment: true },
    }),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students)
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'))),
  ]);
  const s = inst.site;

  return (
    <SiteFrame inst={inst}>
      <section style={{ background: 'var(--acc)', color: '#fff', padding: 'clamp(32px,6vw,72px) max(5vw,16px)' }}>
        <p style={{ margin: '0 0 8px', opacity: 0.9 }}>{T.label}{inst.established ? ` · প্রতিষ্ঠিত ${bn(inst.established)}` : ''}</p>
        <h1 style={{ fontSize: 'clamp(32px,4.6vw,52px)', lineHeight: 1.05, maxWidth: 900 }}>{s.heroTitle || inst.name}</h1>
        {s.heroSubtitle && <p style={{ fontSize: 18, opacity: 0.9, maxWidth: 680 }}>{s.heroSubtitle}</p>}
      </section>
      <section style={{ background: '#eef2ff', padding: '24px max(5vw,16px)', display: 'flex', gap: 40, flexWrap: 'wrap' }}>
        <div><b style={{ fontSize: 34, color: 'var(--acc)', display: 'block' }}>{bn(count.n)}</b>শিক্ষার্থী</div>
        {inst.established && <div><b style={{ fontSize: 34, color: 'var(--acc)', display: 'block' }}>{bn(new Date().getFullYear() - inst.established)}</b>বছরের পথচলা</div>}
      </section>
      <section className="g2" style={{ padding: 'clamp(28px,4vw,56px) max(5vw,16px)' }}>
        <div>
          <h2 style={{ fontSize: 28 }}>{T.head}-এর বাণী</h2>
          <p style={{ fontSize: 17, whiteSpace: 'pre-line' }}>{s.headMessage || 'শীঘ্রই আসছে।'}</p>
          {inst.headName && <p><b>{inst.headName}</b><br /><span className="mute">{T.head}</span></p>}
        </div>
        <div>
          <h2 style={{ fontSize: 28 }}>নোটিশ বোর্ড</h2>
          {list.length ? list.map((n) => (
            <div key={n.id} className="card" style={{ marginBottom: 10 }}>
              <small className="mute">{bnDate(n.publishedOn)}</small>
              <h3 style={{ margin: '.2em 0' }}>{n.title}</h3>
              {n.body && <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{n.body}</p>}
              {n.attachment && <Link className="btn s" style={{ marginTop: 8 }} href={`${instBase(slug)}/docs/${n.attachment.id}`}>PDF দেখুন</Link>}
            </div>
          )) : <p className="mute">এখনো কোনো নোটিশ নেই।</p>}
        </div>
      </section>
    </SiteFrame>
  );
}
