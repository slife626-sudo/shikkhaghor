import { asc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { SiteFrame } from '@/components/SiteFrame';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, todayBD } from '@/lib/format';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { submitApplication } from './actions';

export const metadata: Metadata = { title: 'ভর্তির আবেদন' };

export default async function ApplyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ no?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const P = term(inst.type).program;
  const cls = await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) });
  const open = inst.site.admissionOpen !== false;

  return (
    <SiteFrame inst={inst} active="apply">
      <main style={{ padding: 'clamp(28px,4vw,56px) max(5vw,16px)', maxWidth: 900, margin: '0 auto' }}>
        {sp.no ? (
          <div className="card" style={{ textAlign: 'center' }}>
            <h1 style={{ fontSize: 32 }}>আবেদন জমা হয়েছে</h1>
            <p style={{ fontSize: 18 }}>আপনার আবেদন নম্বর <b>{sp.no}</b>। নম্বরটা লিখে রাখুন — {inst.name} থেকে আপনার মোবাইলে যোগাযোগ করা হবে।</p>
          </div>
        ) : !open ? (
          <div className="card"><h1>ভর্তির আবেদন</h1><p>এই মুহূর্তে অনলাইনে ভর্তির আবেদন বন্ধ আছে। বিস্তারিত জানতে প্রতিষ্ঠানে যোগাযোগ করুন{inst.phone ? `: ${bn(inst.phone)}` : ''}।</p></div>
        ) : (
          <form action={submitApplication.bind(null, slug)} className="card">
            <h1 style={{ fontSize: 32 }}>ভর্তির আবেদন</h1>
            <p className="mute">তারকা (*) চিহ্নিত ঘর পূরণ করা বাধ্যতামূলক। আবেদনের পর প্রতিষ্ঠান থেকে যোগাযোগ করা হবে।</p>
            {sp.e && <p className="alert bad">{sp.e}</p>}
            <div className="fg">
              <label>শিক্ষার্থীর নাম *<input name="studentName" required /></label>
              <label>লিঙ্গ<select name="gender"><option value="male">ছাত্র</option><option value="female">ছাত্রী</option></select></label>
              <label>যে {P}তে ভর্তি হতে চায় *<select name="classId" required>{cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>জন্ম তারিখ<input name="dob" type="date" max={todayBD()} /></label>
              <label>পিতা / অভিভাবকের নাম *<input name="guardianName" required /></label>
              <label>মোবাইল নম্বর *<input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
              <label>ঠিকানা<input name="address" /></label>
              <label>আগের প্রতিষ্ঠান<input name="prevSchool" /></label>
            </div>
            <label className="lb" style={{ marginTop: 12 }}>কিছু জানাতে চাইলে<textarea name="note" maxLength={500} /></label>
            {/* বটের জন্য ফাঁদ — মানুষ এটা দেখতে পায় না */}
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1 }} />
            <div className="actions"><SubmitButton>আবেদন জমা দিন</SubmitButton></div>
          </form>
        )}
      </main>
    </SiteFrame>
  );
}
