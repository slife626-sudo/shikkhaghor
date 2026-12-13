import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { AdmissionPaper, admitReady, statusOf, type PaperPart } from '@/components/AdmissionPaper';
import { PrintButton } from '@/components/PrintButton';
import { SiteFrame } from '@/components/SiteFrame';
import { applicationByToken } from '@/lib/admission-server';
import { bn, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getInstitution } from '@/lib/tenant';

export const metadata: Metadata = { title: 'আবেদনের কপি ও প্রবেশপত্র', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CopyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string; new?: string; v?: string }>;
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
  const canAdmit = admitReady(inst, a);
  const part: PaperPart = sp.v === 'form' ? 'form' : sp.v === 'admit' && canAdmit ? 'admit' : sp.v === 'all' && canAdmit ? 'all' : canAdmit && !sp.v ? 'all' : 'form';
  const link = (v: PaperPart) => `${b}/apply/copy?t=${encodeURIComponent(sp.t ?? '')}&v=${v}`;
  const fileBase = `${a.appNo}${part === 'admit' ? '-admit-card' : part === 'form' ? '-application' : ''}`;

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
          <div className="ad-sec" style={{ display: 'grid', gap: 12 }}>
            <div className="ad-tabs" role="tablist" aria-label="কোনটা দেখবেন">
              <Link role="tab" aria-selected={part === 'form'} className={part === 'form' ? 'on' : ''} href={link('form')}>📄 আবেদন কপি</Link>
              {canAdmit && <Link role="tab" aria-selected={part === 'admit'} className={part === 'admit' ? 'on' : ''} href={link('admit')}>🎫 প্রবেশপত্র</Link>}
              {canAdmit && <Link role="tab" aria-selected={part === 'all'} className={part === 'all' ? 'on' : ''} href={link('all')}>দুটোই একসাথে</Link>}
            </div>
            {!canAdmit && <p className="ad-note" style={{ margin: 0 }}>{a.status === 'rejected' ? 'আবেদন বাতিল হওয়ায় প্রবেশপত্র নেই।' : 'প্রবেশপত্র পাওয়া যাবে প্রতিষ্ঠান থেকে ভর্তি পরীক্ষার রোল দেওয়ার পর — এই পাতাতেই। পরে আবার দেখুন।'}</p>}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <PrintButton label={part === 'admit' ? '🖨 প্রবেশপত্র প্রিন্ট / PDF' : part === 'form' ? '🖨 আবেদন কপি প্রিন্ট / PDF' : '🖨 প্রিন্ট / PDF'} fileName={fileBase} className="ws-btn acc" />
              <Link className="ws-btn line" href={`${b}/apply`}>আরেকটি আবেদন</Link>
            </div>
            <p className="ad-note" style={{ margin: 0 }}>PDF হিসেবে রাখতে: প্রিন্টের ঘরে প্রিন্টার হিসেবে “Save as PDF” বাছাই করুন (মোবাইলে “PDF হিসেবে সংরক্ষণ”)।</p>
          </div>
        </div>
        <AdmissionPaper inst={inst} a={a} className={cls?.name ?? '—'} today={todayBD()} part={part} />
      </div>
    </SiteFrame>
  );
}
