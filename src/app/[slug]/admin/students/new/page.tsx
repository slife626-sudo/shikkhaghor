import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { ImageUpload } from '@/components/ImageUpload';
import { PageHead } from '@/components/PageHead';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { admitStudent } from '../actions';
import { SubmitButton } from '@/components/SubmitButton';

export default async function NewStudent({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string }> }) {
  const { slug } = await params;
  const { e } = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const P = term(inst.type).program;
  const cls = await db.query.classes.findMany({
    where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder), with: { sections: true },
  });

  return (
    <>
      <PageHead title="নতুন ভর্তি" />
      <main className="page">
        {e && <p className="alert bad">{e}</p>}
        <form action={admitStudent.bind(null, slug)} className="card">
          <div className="fg">
            <label>শিক্ষার্থীর নাম *<input name="name" required /></label>
            <label>নাম (ইংরেজিতে)<input name="nameEn" /></label>
            <label>লিঙ্গ<select name="gender"><option value="male">ছাত্র</option><option value="female">ছাত্রী</option></select></label>
            <label>{P} ও শাখা *
              <select name="sectionId" required>
                {cls.flatMap((c) => c.sections.map((s) => <option key={s.id} value={s.id}>{c.name} · {s.name}</option>))}
              </select>
            </label>
            <label>জন্ম তারিখ<input name="dob" type="date" /></label>
            <label>রক্তের গ্রুপ<select name="bloodGroup" defaultValue="">{['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((b) => <option key={b} value={b}>{b || '—'}</option>)}</select></label>
            <label>ধর্ম<select name="religion">{['ইসলাম', 'হিন্দু', 'বৌদ্ধ', 'খ্রিস্টান'].map((r) => <option key={r}>{r}</option>)}</select></label>
            <label>পিতা / অভিভাবকের নাম *<input name="guardianName" required /></label>
            <label>অভিভাবকের মোবাইল *<input name="guardianPhone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
            <label>ঠিকানা<input name="address" /></label>
            <label>বেতনে ছাড়<select name="discountPct" defaultValue="0">{[0, 25, 50, 100].map((d) => <option key={d} value={d}>{d ? `${d}%` : 'নেই'}</option>)}</select></label>
          </div>
          <div style={{ marginTop: 16 }}><ImageUpload slug={slug} institutionId={inst.id} name="photoFileId" label="শিক্ষার্থীর ছবি" /></div>
          <p className="sm mute">একই মোবাইল নম্বরে আগে কোনো অভিভাবক থাকলে নতুন শিক্ষার্থী তাঁর সাথেই যুক্ত হবে (ভাইবোন)।</p>
          <div className="actions"><SubmitButton>ভর্তি সম্পন্ন করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}
