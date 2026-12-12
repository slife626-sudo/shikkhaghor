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

/** মাদ্রাসা/স্কুল ভবনের সাধারণ ছবি — গম্বুজ, মিনার, জানালা */
function MadrasaArt() {
  return (
    <svg viewBox="0 0 520 300" role="img" aria-label="প্রতিষ্ঠানের ভবন" style={{ width: '100%', height: 'auto', display: 'block' }}>
      <circle cx="430" cy="64" r="34" fill="#ffd66b" opacity=".9" />
      <path d="M0 236 Q130 196 260 220 T520 210 V300 H0Z" fill="#fff" opacity=".12" />
      <rect x="96" y="96" width="22" height="166" fill="#f4f1ea" /><path d="M96 96 L107 66 L118 96Z" fill="#2e8b57" /><rect x="92" y="150" width="30" height="6" fill="#d9d4c7" />
      <rect x="402" y="96" width="22" height="166" fill="#e3dfd4" /><path d="M402 96 L413 66 L424 96Z" fill="#2e8b57" /><rect x="398" y="150" width="30" height="6" fill="#d9d4c7" />
      <path d="M200 132 Q260 40 320 132Z" fill="#2e8b57" /><path d="M260 56 L260 40" stroke="#ffd66b" strokeWidth="4" /><circle cx="260" cy="36" r="5" fill="#ffd66b" />
      <rect x="128" y="132" width="264" height="130" fill="#f4f1ea" /><rect x="330" y="132" width="62" height="130" fill="#e3dfd4" />
      <path d="M232 262 V206 Q260 176 288 206 V262Z" fill="#1f5c3c" />
      {[150, 186, 320, 356].map((x) => <path key={x} d={`M${x} 236 V196 Q${x + 13} 180 ${x + 26} 196 V236Z`} fill="#7fb2ff" />)}
      <rect x="116" y="258" width="288" height="10" fill="#d9d4c7" />
      <circle cx="54" cy="222" r="30" fill="#2e8b57" /><rect x="50" y="244" width="8" height="26" fill="#6b4a2f" />
      <circle cx="470" cy="224" r="26" fill="#2e8b57" /><rect x="466" y="244" width="8" height="26" fill="#6b4a2f" />
      <rect y="284" width="520" height="16" fill="#fff" opacity=".25" />
    </svg>
  );
}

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
    <SiteFrame inst={inst} active="home">
      <section style={{ background: 'var(--acc)', color: '#fff', padding: 'clamp(28px,5vw,60px) max(5vw,16px) 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 20, alignItems: 'center' }}>
        <div style={{ paddingBottom: 'clamp(28px,5vw,60px)' }}>
          <p style={{ margin: '0 0 8px', opacity: 0.9 }}>{T.label}{inst.established ? ` · প্রতিষ্ঠিত ${bn(inst.established)}` : ''}</p>
          <h1 style={{ fontSize: 'clamp(32px,4.6vw,52px)', lineHeight: 1.05 }}>{s.heroTitle || inst.name}</h1>
          {s.heroSubtitle && <p style={{ fontSize: 18, opacity: 0.9, maxWidth: 680 }}>{s.heroSubtitle}</p>}
          <div className="row" style={{ marginTop: 18 }}>
            {s.admissionOpen !== false && <Link className="btn" style={{ background: '#fff', color: 'var(--acc)', border: 0 }} href={`${instBase(slug)}/apply`}>ভর্তির আবেদন করুন</Link>}
            {s.showResults !== false && <Link className="btn" style={{ background: 'transparent', color: '#fff', borderColor: '#fff9' }} href={`${instBase(slug)}/results`}>ফলাফল দেখুন</Link>}
          </div>
        </div>
        <MadrasaArt />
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
