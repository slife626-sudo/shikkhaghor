import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { SitePageHero } from '@/components/SitePageHero';
import { instBase } from '@/lib/paths';
import { getInstitution } from '@/lib/tenant';

export const metadata = { title: 'বার্তা', robots: { index: false, follow: false } };

export default async function Sent({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const inst = await getInstitution((await params).slug);
  if (!inst || inst.status === 'suspended') notFound();
  const sp = await searchParams;
  const b = instBase(inst.slug);
  const ok = Boolean(sp.ok) && !sp.e;
  return (
    <SiteFrame inst={inst} active="contact">
      <SitePageHero inst={inst} crumb="যোগাযোগ" title={ok ? 'বার্তা পৌঁছেছে' : 'বার্তা যায়নি'} sub={ok ? 'ধন্যবাদ! প্রয়োজনে আপনার দেওয়া নম্বরে যোগাযোগ করা হবে।' : (sp.e || 'আবার চেষ্টা করুন।')} />
      <div className="ws-in sp-body" style={{ textAlign: 'center' }}>
        <Link className="ws-btn line" href={`${b}/contact${ok ? '' : '#message'}`}>{ok ? '← যোগাযোগ পাতা' : '← আবার লিখুন'}</Link>
      </div>
    </SiteFrame>
  );
}
