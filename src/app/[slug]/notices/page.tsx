import { and, desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { notices } from '@/db/schema';
import { SiteFrame } from '@/components/SiteFrame';
import { bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getInstitution } from '@/lib/tenant';

export const metadata: Metadata = { title: 'নোটিশ বোর্ড' };
export const revalidate = 300;

export default async function PublicNotices({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const list = await db.query.notices.findMany({
    where: and(eq(notices.institutionId, inst.id), eq(notices.isPublic, true)), orderBy: desc(notices.publishedOn), limit: 50, with: { attachment: true },
  });
  return (
    <SiteFrame inst={inst} active="notices">
      <main style={{ padding: 'clamp(28px,4vw,56px) max(5vw,16px)', maxWidth: 900, margin: '0 auto' }}>
        <h1 style={{ fontSize: 36 }}>নোটিশ বোর্ড</h1>
        {list.map((n) => (
          <div key={n.id} className="card" style={{ marginBottom: 10 }}>
            <small className="mute">{bnDate(n.publishedOn)}</small>
            <h3 style={{ margin: '.2em 0' }}>{n.title}</h3>
            {n.body && <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{n.body}</p>}
            {n.attachment && <Link className="btn s" style={{ marginTop: 8 }} href={`${instBase(slug)}/docs/${n.attachment.id}`}>PDF দেখুন</Link>}
          </div>
        ))}
        {!list.length && <p className="mute">এখনো কোনো নোটিশ নেই।</p>}
      </main>
    </SiteFrame>
  );
}
