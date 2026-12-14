import { ImageUpload } from './ImageUpload';

type Opt = { id: string; label: string };
type D = {
  name?: string; nameEn?: string | null; gender?: string; sectionId?: string; dob?: string | null; bloodGroup?: string | null;
  religion?: string | null; guardianName?: string; guardianPhone?: string; address?: string | null; discountPct?: number; photoUrl?: string | null;
};

/** ভর্তি ও সম্পাদনা — দুই ফর্মেই একই ঘর */
export function StudentFields({ slug, institutionId, program, sections, d = {}, session }: {
  slug: string; institutionId: string; program: string; sections: Opt[]; d?: D;
  /** শিক্ষাবর্ষের নাম — শুধু দেখায়; নিজে থেকে বসে (নতুন ভর্তিতে চলতি বছর), বদলায় বর্ষ সমাপনী থেকে */
  session?: string;
}) {
  return (
    <>
      <div className="fg">
        <label>শিক্ষার্থীর নাম *<input name="name" required defaultValue={d.name} /></label>
        <label>নাম (ইংরেজিতে)<input name="nameEn" defaultValue={d.nameEn ?? ''} /></label>
        <label>লিঙ্গ<select name="gender" defaultValue={d.gender ?? 'male'}><option value="male">ছাত্র</option><option value="female">ছাত্রী</option></select></label>
        <label>{program} ও শাখা *
          <select name="sectionId" required defaultValue={d.sectionId}>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        </label>
        {session != null && (
          <label>শিক্ষাবর্ষ / সেশন<input value={session || 'সেট করা নেই'} readOnly disabled title="চলতি শিক্ষাবর্ষ নিজে থেকে বসে — বদলায় একাডেমিক সেটআপ → বর্ষ সমাপনী থেকে" /></label>
        )}
        <label>জন্ম তারিখ<input name="dob" type="date" defaultValue={d.dob ?? ''} /></label>
        <label>রক্তের গ্রুপ<select name="bloodGroup" defaultValue={d.bloodGroup ?? ''}>{['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((b) => <option key={b} value={b}>{b || '—'}</option>)}</select></label>
        <label>ধর্ম<select name="religion" defaultValue={d.religion ?? 'ইসলাম'}>{['ইসলাম', 'হিন্দু', 'বৌদ্ধ', 'খ্রিস্টান'].map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>পিতা / অভিভাবকের নাম *<input name="guardianName" required defaultValue={d.guardianName} /></label>
        <label>অভিভাবকের মোবাইল *<input name="guardianPhone" required inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={d.guardianPhone} /></label>
        <label>ঠিকানা<input name="address" defaultValue={d.address ?? ''} /></label>
        <label>বেতনে ছাড়<select name="discountPct" defaultValue={String(d.discountPct ?? 0)}>{[0, 25, 50, 75, 100].map((x) => <option key={x} value={x}>{x ? `${x}%` : 'নেই'}</option>)}</select></label>
      </div>
      <div style={{ marginTop: 16 }}><ImageUpload slug={slug} institutionId={institutionId} name="photoFileId" label="শিক্ষার্থীর ছবি" initialUrl={d.photoUrl} /></div>
      <p className="sm mute">একই মোবাইল নম্বরে আগে কোনো অভিভাবক থাকলে শিক্ষার্থী তাঁর সাথেই যুক্ত হবে (ভাইবোন)। লিল্লাহ বোর্ডিংয়ের শিক্ষার্থীর জন্য বেতনে ছাড় ১০০% দিন।</p>
    </>
  );
}
