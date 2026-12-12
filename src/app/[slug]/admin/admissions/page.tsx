import { and, asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { admitApplication, rejectApplication } from './actions';

export const metadata = { title: 'অনলাইন ভর্তি' };
const ST = { new: 'নতুন', admitted: 'ভর্তি সম্পন্ন', rejected: 'বাতিল' } as const;

export default async function AdmissionsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; st?: string; sid?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const filter = (['new', 'admitted', 'rejected'].includes(sp.st ?? '') ? sp.st : 'new') as keyof typeof ST;
  const [apps, cls] = await Promise.all([
    db.query.admissionApplications.findMany({ where: and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, filter)), orderBy: desc(admissionApplications.createdAt), limit: 200 }),
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder), with: { sections: true } }),
  ]);
  const cmap = new Map(cls.map((c) => [c.id, c]));
  const base = `${instBase(slug)}/admin/admissions`;

  return (
    <>
      <PageHead title="অনলাইন ভর্তি"><a className="btn" href={`${instBase(slug)}/apply`} target="_blank">আবেদন ফর্ম ↗</a></PageHead>
      <main className="page">
        {sp.ok === 'admitted' && <p className="alert ok">ভর্তি সম্পন্ন — শিক্ষার্থী তৈরি হয়েছে, ভর্তি ফি ও চলতি মাসের ইনভয়েস বসেছে। {sp.sid && <Link href={`${instBase(slug)}/admin/students/${sp.sid}`}>প্রোফাইল দেখুন</Link>}</p>}
        {sp.ok === 'rejected' && <p className="alert ok">আবেদন বাতিল করা হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="row">
          {(Object.keys(ST) as (keyof typeof ST)[]).map((k) => <Link key={k} className={'btn s' + (k === filter ? ' p' : '')} href={`${base}?st=${k}`} style={{ flex: 'none' }}>{ST[k]}</Link>)}
        </div>
        <div className="card">
          <p className="mute sm">ওয়েবসাইটের "ভর্তি" পাতা থেকে জমা পড়া আবেদন। "ভর্তি করুন" চাপলে শিক্ষার্থী তৈরি হয়, রোল ও আইডি বসে আর ইনভয়েস হয়। বাকি তথ্য (ছবি, রক্তের গ্রুপ) পরে প্রোফাইল থেকে যোগ করবেন।</p>
          <div className="list">
            {apps.map((a) => {
              const c = cmap.get(a.classId);
              return (
                <div key={a.id} style={{ display: 'block' }}>
                  <div className="hd" style={{ margin: 0 }}>
                    <span><b>{a.studentName}</b> <span className="mute sm">· {a.appNo} · {bnDate(a.createdAt)}</span><br />
                      <small>{c?.name ?? '—'} · অভিভাবক {a.guardianName} · {bn(a.phone)}{a.data.dob ? ` · জন্ম ${bnDate(a.data.dob)}` : ''}{a.data.prevSchool ? ` · আগের প্রতিষ্ঠান: ${a.data.prevSchool}` : ''}</small>
                      {a.data.note && <><br /><small className="mute">“{a.data.note}”</small></>}
                    </span>
                    <span className="chip">{ST[a.status]}</span>
                  </div>
                  {a.status === 'new' && c && (
                    <div className="row" style={{ marginTop: 8 }}>
                      <form action={admitApplication.bind(null, slug, a.id)} className="row" style={{ flex: '1 1 300px' }}>
                        <select name="sectionId" aria-label="শাখা">{c.sections.map((s) => <option key={s.id} value={s.id}>{c.name} · শাখা {s.name}</option>)}</select>
                        <button className="btn s p">ভর্তি করুন</button>
                      </form>
                      <form action={rejectApplication.bind(null, slug, a.id)}><button className="btn s d">বাতিল</button></form>
                    </div>
                  )}
                </div>
              );
            })}
            {!apps.length && <p className="empty">কোনো আবেদন নেই।</p>}
          </div>
        </div>
      </main>
    </>
  );
}
