import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdmissionHero } from '@/components/AdmissionHero';
import { SiteFrame } from '@/components/SiteFrame';
import { SubmitButton } from '@/components/SubmitButton';
import { getInstitution } from '@/lib/tenant';
import { findApplication } from '../actions';

export const metadata: Metadata = { title: 'আবেদনের অবস্থা ও প্রবেশপত্র' };

export default async function StatusPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  return (
    <SiteFrame inst={inst} active="apply">
      <AdmissionHero inst={inst} crumb="আবেদনের অবস্থা" title="আবেদনের অবস্থা ও প্রবেশপত্র" facts={false}
        sub="আবেদন নম্বর আর আবেদনে দেওয়া এসএমএস মোবাইল নম্বর দিয়ে আবেদনের অবস্থা দেখুন, ফর্মের কপি ও প্রবেশপত্র প্রিন্ট করুন।" />
      <div className="ws-in" style={{ paddingBlock: '32px 64px', maxWidth: 640 }}>
        <form action={findApplication.bind(null, slug)} className="ad-sec ad-form" style={{ gap: 14 }}>
          <h2><em>?</em> আবেদন খুঁজুন</h2>
          {sp.e && <p className="ad-alert">{sp.e}</p>}
          <label className="ad-f"><span>আবেদন নম্বর</span><input name="no" required placeholder="ADM-2026-0001" autoCapitalize="characters" /></label>
          <label className="ad-f"><span>এসএমএস মোবাইল নম্বর</span><input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
          <div className="ad-actions" style={{ marginTop: 4 }}><SubmitButton className="ws-btn acc">দেখুন →</SubmitButton></div>
        </form>
      </div>
    </SiteFrame>
  );
}
