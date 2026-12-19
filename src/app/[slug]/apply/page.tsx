import { publicMeta } from '@/lib/seo';
import { RichView } from '@/components/RichView';
import { asc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { AdmissionForm } from '@/components/AdmissionForm';
import { AdmissionHero } from '@/components/AdmissionHero';
import { SiteFrame } from '@/components/SiteFrame';
import { DOC_KINDS, docsList, isIso, lines } from '@/lib/admission';
import { bn, bnDate, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { activeClasses, getConfig } from '@/lib/config';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { submitAdmission } from './actions';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return { title: 'ভর্তির আবেদন' };
  return publicMeta(inst, slug, { path: '/apply', title: 'ভর্তির আবেদন', description: 'অনলাইনে ভর্তির আবেদন করুন — ' + inst.name });
}

export default async function ApplyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ no?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const s = inst.site;
  const b = instBase(slug);
  const T = term(inst.type, inst.site);
  const today = todayBD();
  // নিষ্ক্রিয় শ্রেণি (একাডেমিক সেটআপ) আবেদন ফর্মে দেখায় না
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type));
  const notYet = isIso(s.admissionStart) && today < s.admissionStart;
  const over = isIso(s.admissionDeadline) && today > s.admissionDeadline;
  const open = s.admissionOpen !== false && !notYet && !over && cls.length > 0;
  const rules = lines(s.admissionRules);
  const docsReq = (s.admissionDocsRequired ?? []).filter((k) => DOC_KINDS.some((d) => d.key === k));
  const session = s.admissionSession ? ` · ${bn(s.admissionSession)}` : '';

  return (
    <SiteFrame inst={inst} active="apply">
      <AdmissionHero inst={inst} title={`ভর্তির আবেদন${session}`}
        sub={`${inst.name}-এ ভর্তির জন্য ঘরে বসেই অনলাইনে আবেদন করুন। আবেদনের পর আবেদন নম্বরসহ ফর্মের কপি ও প্রবেশপত্র প্রিন্ট করা যাবে।`} />

      <div className="ws-in ad-layout" id="form">
        <div>
          {sp.no ? (
            // পুরোনো ফর্মের সফল বার্তা (পুরোনো লিংক থেকে এলে)
            <div className="ad-sec ad-done"><div className="tick">✓</div><h2 style={{ justifyContent: 'center', border: 0 }}>আবেদন জমা হয়েছে</h2><div className="no">{sp.no}</div><p>নম্বরটা লিখে রাখুন।</p></div>
          ) : !open ? (
            <div className="ad-sec ad-done">
              <h2 style={{ justifyContent: 'center', border: 0 }}>{notYet ? 'আবেদন এখনো শুরু হয়নি' : over ? 'আবেদনের সময় শেষ' : 'অনলাইনে আবেদন বন্ধ আছে'}</h2>
              <p>
                {notYet ? `অনলাইনে আবেদন শুরু হবে ${bnDate(s.admissionStart!)} থেকে।` : over ? `আবেদনের শেষ তারিখ ছিল ${bnDate(s.admissionDeadline!)}।` : 'এই মুহূর্তে অনলাইনে ভর্তির আবেদন নেওয়া হচ্ছে না।'}
                {' '}বিস্তারিত জানতে প্রতিষ্ঠানে যোগাযোগ করুন{inst.phone ? `: ${bn(inst.phone)}` : ''}।
              </p>
              <p><Link className="ws-btn line" href={`${b}/apply/status`}>আগের আবেদনের অবস্থা ও প্রবেশপত্র</Link></p>
            </div>
          ) : (
            <>
              {s.admissionNotice && <div className="ad-box notice ad-mobile"><h3>📢 ভর্তি বিজ্ঞপ্তি</h3><RichView value={s.admissionNotice} /></div>}
              {sp.e && <p className="ad-alert" style={{ marginBottom: 16 }}>{sp.e}</p>}
              <AdmissionForm
                slug={slug}
                classes={cls.map((c) => ({ id: c.id, name: c.name }))}
                branches={lines(s.admissionBranches)}
                program={T.program}
                today={today}
                madrasa={inst.type === 'alia' || inst.type === 'qawmi'}
                photoRequired={s.admissionPhotoRequired !== false}
                photoNote={s.admissionPhotoNote}
                docsRequired={docsReq}
                photoUpload={s.admissionPhotoUpload !== false}
                docsUpload={s.admissionDocsUpload === true}
                bringList={docsList(s)}
                submit={submitAdmission}
              />
            </>
          )}
        </div>

        <aside className="ad-aside">
          {s.admissionNotice && <div className="ad-box notice"><h3>📢 ভর্তি বিজ্ঞপ্তি</h3><RichView value={s.admissionNotice} /></div>}
          {open && (
            <div className="ad-box steps">
              <h3>ফর্মের ধাপ</h3>
              <ol className="ad-steps">
                <li><a href="#s-student">শিক্ষার্থীর তথ্য</a></li>
                <li><a href="#s-academic">ভর্তির তথ্য</a></li>
                <li><a href="#s-parents">পিতা-মাতার তথ্য</a></li>
                <li><a href="#s-guardian">অভিভাবক ও যোগাযোগ</a></li>
                <li><a href="#s-address">ঠিকানা</a></li>
                <li><a href="#s-docs">কাগজপত্র</a></li>
                <li><a href="#s-pledge">অঙ্গীকার ও জমা</a></li>
              </ol>
            </div>
          )}
          <div className="ad-box">
            <h3>ভর্তির সময় যা আনতে হবে</h3>
            <ul>
              {docsList(s).map((x, i) => <li key={i}>{x}</li>)}
              {s.admissionPhotoNote && <li>ছবি: {s.admissionPhotoNote}</li>}
            </ul>
          </div>
          {rules.length > 0 && (
            <div className="ad-box" id="rules">
              <h3>ভর্তির নিয়মাবলি</h3>
              <ol>{rules.map((r, i) => <li key={i}>{r}</li>)}</ol>
            </div>
          )}
          {s.admissionFeeNote && <div className="ad-box"><h3>আবেদন ফি</h3><RichView value={s.admissionFeeNote} /></div>}
          <div className="ad-box">
            <h3>সাহায্য দরকার?</h3>
            <p style={{ margin: 0 }}>{inst.phone ? <>ফোন করুন: <a href={`tel:${inst.phone}`}><b>{bn(inst.phone)}</b></a></> : 'প্রতিষ্ঠানের অফিসে যোগাযোগ করুন।'}{s.officeHours ? <><br /><small>{s.officeHours.split(/\r?\n/)[0]}</small></> : null}</p>
          </div>
        </aside>
      </div>
    </SiteFrame>
  );
}
