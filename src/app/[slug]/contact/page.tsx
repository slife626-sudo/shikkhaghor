import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { bn } from '@/lib/format';
import { mapSrc } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata: Metadata = { title: 'যোগাযোগ' };
export const revalidate = 3600;

export default async function Contact({ params }: { params: Promise<{ slug: string }> }) {
  const inst = await getInstitution((await params).slug);
  if (!inst || inst.status === 'suspended') notFound();
  const map = mapSrc(inst.site.mapEmbed ?? '');
  return (
    <SiteFrame inst={inst} active="contact">
      <main className="g2" style={{ padding: 'clamp(28px,4vw,56px) max(5vw,16px)' }}>
        <div>
          <h1 style={{ fontSize: 36 }}>যোগাযোগ</h1>
          <p style={{ fontSize: 18 }}>{inst.address}</p>
          <p>
            {inst.phone && <>ফোন: <b>{bn(inst.phone)}</b><br /></>}
            {inst.email && <>ইমেইল: <b>{inst.email}</b><br /></>}
            {inst.eiin && <>EIIN: <b>{bn(inst.eiin)}</b><br /></>}
            {inst.headName && <>{term(inst.type).head}: <b>{inst.headName}</b></>}
          </p>
        </div>
        <div className="card">
          <h3>অফিস সময়</h3>
          <p style={{ whiteSpace: 'pre-line' }}>{inst.site.officeHours || 'শনি – বৃহস্পতিবার, সকাল ৮টা – বিকাল ৪টা\nশুক্রবার বন্ধ'}</p>
        </div>
        {map && <iframe className="ws-map" src={map} title={`${inst.name}-এর ম্যাপ`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" style={{ gridColumn: '1 / -1', minHeight: 360 }} />}
      </main>
    </SiteFrame>
  );
}
