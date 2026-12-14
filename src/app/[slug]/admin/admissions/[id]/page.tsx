import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { AdmissionPaper, statusOf, type PaperPart } from '@/components/AdmissionPaper';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { DOC_KINDS, REVIEW } from '@/lib/admission';
import { bn, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { admitApplication, deleteApplication, rejectApplication, reopenApplication, reviewApplication } from '../actions';

export const metadata = { title: 'ভর্তির আবেদন' };

export default async function ApplicationPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; e?: string; sid?: string; v?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, canDelete } = await permsFor(slug, ['admin']);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = await db.query.admissionApplications.findFirst({ where: and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id)) });
  if (!a) notFound();
  const c = await db.query.classes.findFirst({ where: eq(classes.id, a.classId), with: { sections: true } });
  const d = a.data;
  const st = statusOf(a);
  const part: PaperPart = sp.v === 'form' || sp.v === 'admit' ? sp.v : 'all';
  const base = `${instBase(slug)}/admin/admissions`;
  const docs = DOC_KINDS.filter((k) => d['doc_' + k.key]);
  const call = [d.fatherMobile && ['পিতা', d.fatherMobile], d.motherMobile && ['মাতা', d.motherMobile], d.gMobile && ['অভিভাবক', d.gMobile]].filter(Boolean) as [string, string][];

  return (
    <>
      <PageHead title={a.studentName} sub={`${a.appNo} · ${st.text}`}>
        <Link className="btn" href={base}>← সব আবেদন</Link>
        <PrintButton fileName={`${a.appNo}${part === 'admit' ? '-admit-card' : part === 'form' ? '-application' : ''}`} />
      </PageHead>
      <main className="page">
        <div className="noprint" style={{ display: 'grid', gap: 12 }}>
          {sp.ok === 'saved' && <p className="alert ok">সংরক্ষণ হয়েছে।</p>}
          {sp.ok === 'admitted' && <p className="alert ok">ভর্তি সম্পন্ন — শিক্ষার্থী তৈরি হয়েছে (ছবি, রক্তের গ্রুপ, জন্ম তারিখসহ)। {a.studentId && <Link href={`${instBase(slug)}/admin/students/${a.studentId}`}>প্রোফাইল দেখুন</Link>}</p>}
          {sp.ok === 'rejected' && <p className="alert ok">আবেদন বাতিল করা হয়েছে।</p>}
          {sp.ok === 'reopened' && <p className="alert ok">আবেদন আবার "নতুন" তালিকায় এসেছে।</p>}
          {sp.e && <p className="alert bad">{sp.e}</p>}
          {d.uploadFailed && <p className="alert">এই আবেদনের ছবি / কাগজ আপলোড হয়নি — ভর্তির সময় কাগজ দেখে নিন।</p>}
        </div>

        <div className="ad-adm">
          <div style={{ minWidth: 0, overflowX: 'auto' }}>
            <div className="row noprint" style={{ marginBottom: 10 }}>
              {([['all', 'দুটোই'], ['form', 'শুধু আবেদন কপি'], ['admit', 'শুধু প্রবেশপত্র']] as const).map(([k, t]) => (
                <Link key={k} className={'btn s' + (part === k ? ' p' : '')} href={`${base}/${a.id}?v=${k}`} style={{ flex: 'none' }}>{t}</Link>
              ))}
            </div>
            <AdmissionPaper inst={inst} a={a} className={c?.name ?? '—'} today={todayBD()} part={part} />
          </div>

          <div className="noprint" style={{ display: 'grid', gap: 16 }}>
            <div className="card">
              <h2>অবস্থা: <span className="chip">{st.text}</span></h2>
              {a.status === 'new' && c && (
                <>
                  <form action={admitApplication.bind(null, slug, a.id)} style={{ display: 'grid', gap: 10 }}>
                    <input type="hidden" name="from" value="detail" />
                    <label className="lb">শাখা<select name="sectionId">{c.sections.map((s) => <option key={s.id} value={s.id}>{c.name} · শাখা {s.name}</option>)}</select></label>
                    <label className="lb">বেতনে ছাড় (%)<input name="discountPct" type="number" min={0} max={100} defaultValue={d.orphan && d.orphan !== 'no' ? 100 : 0} /></label>
                    <button className="btn p">ভর্তি করুন</button>
                  </form>
                  <p className="mute sm">ভর্তি করলে শিক্ষার্থী তৈরি হয় — নাম (বাংলা ও ইংরেজি), জন্ম তারিখ, রক্তের গ্রুপ, ধর্ম, ঠিকানা আর ছবি আবেদন থেকে বসে; রোল, আইডি ও ইনভয়েস নিজে থেকে হয়।</p>
                  <form action={rejectApplication.bind(null, slug, a.id)}><input type="hidden" name="from" value="detail" /><button className="btn s d">আবেদন বাতিল</button></form>
                </>
              )}
              {a.status === 'admitted' && a.studentId && <Link className="btn" href={`${instBase(slug)}/admin/students/${a.studentId}`}>শিক্ষার্থীর প্রোফাইল</Link>}
              {a.status === 'rejected' && <form action={reopenApplication.bind(null, slug, a.id)}><button className="btn s">আবার "নতুন" করুন</button></form>}
              {canDelete && (
                <details>
                  <summary className="sm bad" style={{ cursor: 'pointer' }}>আবেদন একেবারে মুছুন</summary>
                  <form action={deleteApplication.bind(null, slug, a.id)} style={{ marginTop: 6 }}>
                    <p className="sm mute" style={{ margin: '0 0 6px' }}>আবেদনটি তালিকা থেকে চিরতরে মুছে যাবে, ফেরত আনা যাবে না।{a.studentId ? ' ভর্তি হওয়া শিক্ষার্থী থেকে যাবে।' : ''}</p>
                    <button className="btn s d">হ্যাঁ, মুছে ফেলুন</button>
                  </form>
                </details>
              )}
            </div>

            <form action={reviewApplication.bind(null, slug, a.id)} className="card" style={{ display: 'grid', gap: 10 }}>
              <h2>যাচাই ও ভর্তি পরীক্ষা</h2>
              <label className="lb">যাচাইয়ের ফল<select name="review" defaultValue={d.review ?? ''}>{Object.entries(REVIEW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <div className="fg">
                <label>ভর্তি পরীক্ষার রোল<input name="roll" inputMode="numeric" defaultValue={d.roll ?? ''} /></label>
                <label>প্রাপ্ত নম্বর<input name="marks" defaultValue={d.marks ?? ''} /></label>
              </div>
              <label className="lb">পরীক্ষার তারিখ ও সময় (শুধু এই আবেদনের জন্য)<input name="testDate" defaultValue={d.testDate ?? ''} placeholder={inst.site.admissionTestDate || 'যেমন ২৪ জানুয়ারি, সকাল ৯টা'} /></label>
              <label className="lb">অফিসের মন্তব্য (শুধু অ্যাডমিন দেখে)<textarea name="remark" defaultValue={d.remark ?? ''} maxLength={300} /></label>
              <button className="btn p">সংরক্ষণ</button>
              <p className="mute sm" style={{ margin: 0 }}>"নির্বাচিত / অপেক্ষমাণ / অনির্বাচিত" অভিভাবক আবেদনের অবস্থা পাতায় দেখতে পান; রোল ও তারিখ প্রবেশপত্রে ছাপা হয়।</p>
            </form>

            <div className="card">
              <h2>যোগাযোগ</h2>
              <div className="list">
                <div><span>এসএমএস নম্বর</span><a href={`tel:${a.phone}`}>{bn(a.phone)}</a></div>
                {call.map(([k, v]) => <div key={k}><span>{k}</span><a href={`tel:${v}`}>{bn(v)}</a></div>)}
                {d.fatherWhatsapp && <div><span>হোয়াটসঅ্যাপ</span><a href={`https://wa.me/88${d.fatherWhatsapp}`} target="_blank" rel="noreferrer">{bn(d.fatherWhatsapp)}</a></div>}
              </div>
            </div>

            <div className="card">
              <h2>কাগজপত্র</h2>
              {docs.length ? (
                <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}>
                  {docs.map((k) => (
                    <a key={k.key} href={d['doc_' + k.key]} target="_blank" rel="noreferrer" style={{ display: 'grid', gap: 4, fontSize: 13, textDecoration: 'none' }}>
                      <img src={d['doc_' + k.key]} alt={k.label} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
                      {k.label}
                    </a>
                  ))}
                </div>
              ) : <p className="mute">কোনো কাগজ আপলোড হয়নি।</p>}
            </div>
            {d.note && <div className="card"><h2>আবেদনকারীর বার্তা</h2><p style={{ margin: 0 }}>{d.note}</p></div>}
          </div>
        </div>
      </main>
    </>
  );
}
