import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { AdmissionPaper, statusOf } from '@/components/AdmissionPaper';
import { PrintButton } from '@/components/PrintButton';
import { SiteFrame } from '@/components/SiteFrame';
import { applicationByToken } from '@/lib/admission-server';
import { bn, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getInstitution } from '@/lib/tenant';

export const metadata: Metadata = { title: 'আবেদনের কপি ও প্রবেশপত্র', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CopyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string; new?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const a = await applicationByToken(inst.id, sp.t ?? '');
  if (!a) notFound();
  const cls = await db.query.classes.findFirst({ where: eq(classes.id, a.classId) });
  const st = statusOf(a);
  const b = instBase(slug);

  return (
    <SiteFrame inst={inst} active="apply">
      <div className="ws-in" style={{ paddingBlock: '28px 56px' }}>
        <div className="ad-noprint" style={{ display: 'grid', gap: 16, marginBottom: 20 }}>
          {sp.new ? (
            <div className="ad-sec ad-done">
              <div className="tick">✓</div>
              <h2 style={{ justifyContent: 'center', border: 0, margin: 0 }}>আবেদন সফলভাবে জমা হয়েছে</h2>
              <div className="no">{a.appNo}</div>
              <p style={{ margin: '0 auto', maxWidth: 560 }}>
                আবেদন নম্বরটি লিখে রাখুন। নিচের কপি ও প্রবেশপত্র প্রিন্ট করুন বা এই পাতার লিংক সংরক্ষণ করুন।
                পরে <Link href={`${b}/apply/status`}>আবেদনের অবস্থা</Link> পাতায় আবেদন নম্বর ও মোবাইল নম্বর ({bn(a.phone)}) দিয়ে আবার দেখা যাবে।
              </p>
              {a.data.uploadFailed && <p className="ad-alert" style={{ marginTop: 12 }}>ছবি / কাগজ আপলোড হয়নি — ভর্তির সময় কাগজগুলো সাথে আনুন।</p>}
            </div>
          ) : (
            <div className="ad-sec" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div><b>{a.studentName}</b> · {a.appNo}<br /><span className={`ad-status ${st.tone}`}>{st.text}</span>{a.data.roll && <> · ভর্তি পরীক্ষার রোল: <b>{bn(a.data.roll)}</b></>}</div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PrintButton />
            <Link className="btn" href={`${b}/apply`}>আরেকটি আবেদন</Link>
          </div>
        </div>
        <AdmissionPaper inst={inst} a={a} className={cls?.name ?? '—'} today={todayBD()} />
      </div>
    </SiteFrame>
  );
}
