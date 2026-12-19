import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { feedback } from '@/db/schema-extra';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig, pathEnabled } from '@/lib/config';
import { orEmpty } from '@/lib/db-ready';
import { catLabel, FEEDBACK_CATS, FEEDBACK_STATUS } from '@/lib/feedback';
import { bnDate } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { submitFeedback } from '../actions';

export const metadata = { title: 'মতামত ও অভিযোগ' };

export default async function PortalFeedback({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, guardian, kids } = await requireGuardian(slug);
  const base = `${instBase(slug)}/portal`;
  if (!pathEnabled(getConfig(inst.site, inst.type), '/feedback')) {
    return <main className="page"><p className="empty">এই সুবিধা এখন চালু নেই।</p><Link className="btn" href={base}>← পোর্টাল</Link></main>;
  }
  const mine = await orEmpty(db.select().from(feedback)
    .where(and(eq(feedback.institutionId, inst.id), eq(feedback.guardianId, guardian.id))).orderBy(desc(feedback.createdAt)).limit(30));
  const kidName = new Map(kids.map((k) => [k.id, k.name]));

  return (
    <main className="page" style={{ margin: '0 auto', maxWidth: 760 }}>
      <div className="row"><Link className="btn s" href={base}>← পোর্টাল</Link></div>
      {sp.ok && <p className="alert ok">ধন্যবাদ! আপনার বার্তা প্রতিষ্ঠানের কাছে পৌঁছেছে। উত্তর দিলে এই পাতায় দেখতে পাবেন।</p>}
      {sp.e && <p className="alert bad">{sp.e}</p>}
      <form className="card" action={submitFeedback.bind(null, slug)}>
        <h2>মতামত, পরামর্শ বা অভিযোগ</h2>
        <p className="sm mute" style={{ marginTop: 0 }}>সরাসরি প্রতিষ্ঠানের কর্তৃপক্ষের কাছে যাবে।</p>
        <div className="fg">
          <label>বিষয়<select name="category" defaultValue="suggestion">{FEEDBACK_CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
          {kids.length > 0 && <label>কোন সন্তানের বিষয়ে<select name="studentId" defaultValue={kids.length === 1 ? kids[0].id : ''}><option value="">— সাধারণ</option>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>}
        </div>
        <label className="lb" style={{ marginTop: 10 }}>আপনার কথা<textarea name="message" rows={6} required minLength={10} maxLength={2000} placeholder="বিস্তারিত লিখুন…" /></label>
        <label className="sm" style={{ display: 'block', margin: '8px 0' }}><input type="checkbox" name="anonymous" /> আমার নাম কর্তৃপক্ষের তালিকায় দেখাবে না</label>
        <p className="sm mute" style={{ margin: '0 0 10px' }}>নাম না দেখালেও উত্তর এই পাতায় আপনি দেখতে পাবেন।</p>
        <SubmitButton>পাঠান</SubmitButton>
      </form>

      <div className="card">
        <h2>আমার পাঠানো বার্তা</h2>
        {mine.length ? (
          <div style={{ display: 'grid', gap: 12 }}>{mine.map((f) => (
            <div key={f.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <b>{catLabel(f.category)}{f.studentId && kidName.get(f.studentId) ? ` · ${kidName.get(f.studentId)}` : ''}</b>
                <span className={'sm ' + FEEDBACK_STATUS[f.status].cls}>{FEEDBACK_STATUS[f.status].label} · {bnDate(f.createdAt.toISOString().slice(0, 10))}</span>
              </div>
              <p style={{ whiteSpace: 'pre-line', margin: '6px 0' }}>{f.message}</p>
              {f.reply && <div style={{ background: 'var(--pale)', borderRadius: 8, padding: '8px 10px' }}><b className="sm">প্রতিষ্ঠানের উত্তর{f.repliedAt ? ` · ${bnDate(f.repliedAt.toISOString().slice(0, 10))}` : ''}</b><p style={{ whiteSpace: 'pre-line', margin: '4px 0 0' }}>{f.reply}</p></div>}
            </div>
          ))}</div>
        ) : <p className="empty">এখনো কিছু পাঠাননি।</p>}
      </div>
    </main>
  );
}
