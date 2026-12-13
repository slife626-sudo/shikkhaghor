import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { RichTextEditor } from '@/components/RichTextEditor';
import { editorHtml } from '@/lib/rich-text';
import { SubmitButton } from '@/components/SubmitButton';
import { DEFAULT_DOCS_LIST, DOC_KINDS, isIso } from '@/lib/admission';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveAdmissionSettings } from '../actions';

export const metadata = { title: 'ভর্তি ফর্মের সেটিংস' };

export default async function AdmissionSettingsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const s = inst.site;
  const madrasa = inst.type === 'alia' || inst.type === 'qawmi';
  const docs = s.admissionDocsRequired ?? [];
  const oldDeadline = s.admissionDeadline && !isIso(s.admissionDeadline) ? s.admissionDeadline : '';

  return (
    <>
      <PageHead title="ভর্তি ফর্মের সেটিংস">
        <Link className="btn" href={`${instBase(slug)}/admin/admissions`}>← অনলাইন ভর্তি</Link>
        <a className="btn" href={`${instBase(slug)}/apply`} target="_blank">ফর্ম দেখুন ↗</a>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">সংরক্ষণ হয়েছে — ওয়েবসাইটের ভর্তি পাতায় এখনই দেখা যাবে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form action={saveAdmissionSettings.bind(null, slug)} style={{ display: 'grid', gap: 16 }}>
          <div className="card" style={{ display: 'grid', gap: 12 }}>
            <h2>সময়সূচি</h2>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600 }}>
              <input type="checkbox" name="admissionOpen" defaultChecked={s.admissionOpen !== false} style={{ width: 22, minHeight: 22 }} /> অনলাইনে আবেদন চালু
            </label>
            <div className="fg">
              <label>সেশন / শিক্ষাবর্ষ<input name="admissionSession" defaultValue={s.admissionSession ?? ''} placeholder="যেমন ২০২৭" /></label>
              <label>আবেদন শুরু<input type="date" name="admissionStart" defaultValue={isIso(s.admissionStart) ? s.admissionStart : ''} /></label>
              <label>আবেদনের শেষ তারিখ<input type="date" name="admissionDeadline" defaultValue={isIso(s.admissionDeadline) ? s.admissionDeadline : ''} /></label>
              <label>প্রবেশপত্র পাওয়া যাবে<select name="admissionAdmitWhen" defaultValue={s.admissionAdmitWhen ?? 'always'}><option value="always">আবেদনের সাথে সাথেই</option><option value="roll">অফিস রোল নম্বর দেওয়ার পর</option></select></label>
              <label>ভর্তি পরীক্ষা (তারিখ ও সময়)<input name="admissionTestDate" defaultValue={s.admissionTestDate ?? ''} placeholder="যেমন ২৪ জানুয়ারি ২০২৭, সকাল ৯টা" /></label>
            </div>
            {oldDeadline && <p className="mute sm" style={{ margin: 0 }}>এখন শেষ তারিখ লেখা আছে: “{oldDeadline}”। তারিখ বাছাই করলে শেষ তারিখের পরে ফর্ম নিজে থেকে বন্ধ হবে।</p>}
            <p className="mute sm" style={{ margin: 0 }}>শুরু ও শেষ তারিখ দিলে সেই সময়ের বাইরে ফর্ম নিজে থেকে বন্ধ থাকে।</p>
          </div>

          <div className="card" style={{ display: 'grid', gap: 12 }}>
            <h2>ফর্মের ঘর</h2>
            <label className="lb">শাখা / বিভাগ — প্রতি লাইনে একটি (ফাঁকা রাখলে ফর্মে শাখার ঘর থাকবে না)
              <textarea name="admissionBranches" defaultValue={s.admissionBranches ?? ''} placeholder={madrasa ? 'বালক শাখা\nবালিকা শাখা\nহিফজ বিভাগ' : 'বালক শাখা\nবালিকা শাখা'} />
            </label>
            <label className="lb">ভর্তির সময় যা সাথে আনতে হবে — প্রতি লাইনে একটি (ফর্মে, পাশের বাক্সে আর প্রিন্ট কপিতে দেখাবে)
              <textarea name="admissionDocsList" rows={7} defaultValue={s.admissionDocsList ?? DEFAULT_DOCS_LIST.join('\n')} />
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input type="checkbox" name="admissionPhotoUpload" defaultChecked={s.admissionPhotoUpload !== false} style={{ width: 20, minHeight: 20 }} /> ফর্মে শিক্ষার্থীর ছবি আপলোডের ঘর
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input type="checkbox" name="admissionDocsUpload" defaultChecked={s.admissionDocsUpload === true} style={{ width: 20, minHeight: 20 }} /> ফর্মে কাগজপত্রের ছবি আপলোডের ঘর <small className="mute">(বন্ধ থাকলে শুধু ওপরের তালিকা দেখায়)</small>
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input type="checkbox" name="admissionPhotoRequired" defaultChecked={s.admissionPhotoRequired !== false} style={{ width: 20, minHeight: 20 }} /> শিক্ষার্থীর ছবি বাধ্যতামূলক
            </label>
            <label className="lb">ছবির নির্দেশনা<input name="admissionPhotoNote" defaultValue={s.admissionPhotoNote ?? ''} placeholder={madrasa ? 'ছাত্রদের পাঞ্জাবি-টুপি পরা ছবি' : 'স্কুল ড্রেস পরা ছবি'} /></label>
            <div className="lb">আপলোড চালু থাকলে বাধ্যতামূলক কাগজ (বাকিগুলো ঐচ্ছিক থাকবে)
              <div className="row" style={{ alignItems: 'center' }}>
                {DOC_KINDS.filter((d) => d.key !== 'extra').map((d) => (
                  <label key={d.key} style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 'none', color: 'var(--ink)' }}>
                    <input type="checkbox" name="docsRequired" value={d.key} defaultChecked={docs.includes(d.key)} style={{ width: 20, minHeight: 20 }} /> {d.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="card" style={{ display: 'grid', gap: 12 }}>
            <h2>পাতার লেখা</h2>
            <div className="lb" style={{ display: 'grid', gap: 6 }}>ভর্তি বিজ্ঞপ্তি (ফর্মের পাশে হলুদ বাক্সে)<RichTextEditor name="admissionNotice" initial={editorHtml(s.admissionNotice)} minHeight={130} maxLength={4000} /></div>
            <label className="lb">ভর্তির নিয়মাবলি — প্রতি লাইনে একটি<textarea name="admissionRules" defaultValue={s.admissionRules ?? ''} rows={6} /></label>
            <div className="lb" style={{ display: 'grid', gap: 6 }}>আবেদন ফি ও পরিশোধের নিয়ম (প্রথম লাইন ওপরের তারিখের সারিতেও দেখায়)<RichTextEditor name="admissionFeeNote" initial={editorHtml(s.admissionFeeNote)} minHeight={110} maxLength={3000} /></div>
          </div>
          <div><SubmitButton>সংরক্ষণ করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}
