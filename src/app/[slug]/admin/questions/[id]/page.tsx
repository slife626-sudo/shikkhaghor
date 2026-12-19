import { and, desc, eq, notInArray } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { qbQuestions } from '@/db/schema-questions';
import { PageHead } from '@/components/PageHead';
import { QuestionFields } from '@/components/QuestionFields';
import { QuestionView } from '@/components/QuestionView';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/qpaper.css';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { KIND_LABEL, KINDS, paperTotal, preview, SET_NAMES, sectionMarks } from '@/lib/qpaper';
import { canEdit, loadPaper, STATUS_LABEL } from '@/lib/qpaper-server';
import { qpFontClass } from '@/lib/qp-fonts';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { addFromBank, addNew, deletePaper, editItem, moveItem, savePaperHead, saveSections, setPaperStatus } from '../actions';

export const metadata = { title: 'প্রশ্নপত্র সম্পাদনা' };

const MSG: Record<string, string> = {
  created: 'প্রশ্নপত্র তৈরি হয়েছে — এখন বিভাগে প্রশ্ন যোগ করুন।', head: 'সেভ হয়েছে।', sections: 'বিভাগ সেভ হয়েছে।', item: 'প্রশ্ন সেভ হয়েছে।', removed: 'প্রশ্ন সরানো হয়েছে।',
  'status-submitted': 'অ্যাডমিনের কাছে জমা দেওয়া হয়েছে।', 'status-final': 'প্রশ্নপত্র চূড়ান্ত ও লক হয়েছে।', 'status-draft': 'খসড়া অবস্থায় ফিরেছে — এখন বদলানো যাবে।',
};

export default async function PaperEditor({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; e?: string; edit?: string; add?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const { p, items, cls, sub, exam } = await loadPaper(ctx, id);
  const editable = canEdit(ctx, p);
  const admin = ctx.role === 'admin';
  const year = await getCurrentYear(ctx.inst.id);
  const [exs, bank] = await Promise.all([
    year ? db.select({ id: exams.id, name: exams.name }).from(exams).where(and(eq(exams.institutionId, ctx.inst.id), eq(exams.yearId, year.id))).orderBy(desc(exams.createdAt)) : Promise.resolve([]),
    editable ? db.select().from(qbQuestions).where(and(
      eq(qbQuestions.institutionId, ctx.inst.id), eq(qbQuestions.subjectId, p.subjectId),
      ...(items.some((i) => i.questionId) ? [notInArray(qbQuestions.id, items.map((i) => i.questionId).filter((x): x is string => Boolean(x)))] : []),
    )).orderBy(desc(qbQuestions.updatedAt)).limit(500) : Promise.resolve([]),
  ]);
  const total = paperTotal(p.sections, items);
  const diff = total - p.fullMarks;
  const base = `${instBase(slug)}/admin/questions`;
  const here = `${base}/${p.id}`;
  const ok = sp.ok?.startsWith('added-') ? `${bn(Number(sp.ok.slice(6)))}টি প্রশ্ন যোগ হয়েছে।` : sp.ok ? MSG[sp.ok] : '';
  const mcqCount = items.filter((i) => i.kind === 'mcq').length;

  return (
    <>
      <PageHead title={p.title} sub={`${cls} · ${sub} · পূর্ণমান ${bn(p.fullMarks)} · ${STATUS_LABEL[p.status]}`}>
        <Link className="btn" href={base}>← প্রশ্নপত্র</Link>
        <Link className="btn p" href={`${here}/print`}>দেখুন / প্রিন্ট</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {ok && <p className="alert ok">{ok}</p>}

        {/* অবস্থা ও নম্বরের হিসাব */}
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <b className={diff === 0 ? 'ok' : 'bad'}>প্রশ্নের মোট নম্বর {bn(total)} / পূর্ণমান {bn(p.fullMarks)}</b>
              <div className="sm mute">{diff === 0 ? 'নম্বর মিলেছে।' : diff < 0 ? `আরও ${bn(-diff)} নম্বরের প্রশ্ন লাগবে।` : `${bn(diff)} নম্বর বেশি হয়েছে — "যেকোনো কয়টি" ঠিক করুন বা প্রশ্ন কমান।`}
                {' '}{p.sections.map((s) => `${s.title.split(':')[0]}: ${bn(sectionMarks(s, items.filter((i) => i.sectionId === s.id).map((i) => i.marks)))}`).join(' · ')}</div>
            </div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {!admin && p.status === 'draft' && <form action={setPaperStatus.bind(null, slug, p.id, 'submitted')}><SubmitButton className="btn p">অ্যাডমিনের কাছে জমা দিন</SubmitButton></form>}
              {!admin && p.status === 'submitted' && <form action={setPaperStatus.bind(null, slug, p.id, 'draft')}><SubmitButton>ফিরিয়ে নিন</SubmitButton></form>}
              {admin && p.status !== 'final' && <form action={setPaperStatus.bind(null, slug, p.id, 'final')}><SubmitButton className="btn p">চূড়ান্ত করুন (লক)</SubmitButton></form>}
              {admin && p.status === 'submitted' && <form action={setPaperStatus.bind(null, slug, p.id, 'draft')}><SubmitButton>সংশোধনের জন্য ফেরত</SubmitButton></form>}
              {admin && p.status === 'final' && <form action={setPaperStatus.bind(null, slug, p.id, 'draft')}><SubmitButton>লক খুলুন</SubmitButton></form>}
            </div>
          </div>
          {!editable && <p className="sm mute" style={{ marginTop: 8 }}>{p.status === 'final' ? 'চূড়ান্ত প্রশ্নপত্র — শুধু দেখা ও প্রিন্ট।' : 'জমা দেওয়া হয়েছে — অ্যাডমিন দেখছেন। বদলাতে চাইলে "ফিরিয়ে নিন"।'}</p>}
        </div>

        {editable && (
          <details className="card" open={sp.ok === 'created'}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>শিরোনাম, সময়, নির্দেশনা ও MCQ সেট</summary>
            <form action={savePaperHead.bind(null, slug, p.id)} style={{ marginTop: 10 }}>
              <div className="fg">
                <label>শিরোনাম<input name="title" defaultValue={p.title} required /></label>
                <label>পরীক্ষা<select name="examId" defaultValue={p.examId ?? ''}><option value="">—</option>{exs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}{exam && p.examId && !exs.some((e) => e.id === p.examId) && <option value={p.examId}>{exam.name}</option>}</select></label>
                <label>পূর্ণমান<input name="fullMarks" defaultValue={p.fullMarks} inputMode="decimal" /></label>
                <label>সময়<input name="duration" defaultValue={p.duration ?? ''} placeholder="যেমন ৩ ঘণ্টা" /></label>
                <label>MCQ সেট<select name="sets" defaultValue={String(p.sets)}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{bn(n)}টি ({SET_NAMES.slice(0, n).join(', ')})</option>)}</select></label>
                <label><input type="checkbox" name="shuffleOptions" defaultChecked={p.shuffleOptions} /> অন্য সেটে উত্তরের (ক/খ/গ/ঘ) ক্রমও বদলাও</label>
              </div>
              <label className="lb" style={{ marginTop: 10 }}>নির্দেশনা (প্রশ্নপত্রের ওপরে)<textarea name="instructions" defaultValue={p.instructions ?? ''} dir="auto" rows={2} placeholder="যেমন: ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।" /></label>
              <p className="sm mute">সেট ক-তে প্রশ্ন যেমন সাজিয়েছেন তেমন থাকে; খ, গ, ঘ সেটে প্রশ্নের ক্রম এলোমেলো হয়। "উপরের সবগুলো"/"কোনোটিই নয়" ধরনের উত্তর থাকলে সেই প্রশ্নের উত্তরের ক্রম বদলায় না।</p>
              <SubmitButton>সেভ করুন</SubmitButton>
            </form>
          </details>
        )}

        {editable && (
          <details className="card">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>বিভাগ — নাম, নির্দেশনা, "যেকোনো কয়টির উত্তর", নতুন বিভাগ</summary>
            <form action={saveSections.bind(null, slug, p.id)} style={{ marginTop: 10 }}>
              {p.sections.map((s) => (
                <div key={s.id} className="fg" style={{ borderTop: '1px solid var(--line)', paddingTop: 8, marginTop: 8 }}>
                  <label>বিভাগ ({KIND_LABEL[s.kind]})<input name={`title_${s.id}`} defaultValue={s.title} /></label>
                  <label>নির্দেশনা<input name={`note_${s.id}`} defaultValue={s.note ?? ''} placeholder="যেমন: যেকোনো ৭টি প্রশ্নের উত্তর দাও" /></label>
                  <label>যেকোনো কয়টির উত্তর<input name={`ans_${s.id}`} defaultValue={s.answer ? String(s.answer) : ''} inputMode="numeric" placeholder="ফাঁকা = সবগুলো" /></label>
                  <label><input type="checkbox" name="remove" value={s.id} /> বিভাগটি বাদ দাও (খালি হলে)</label>
                </div>
              ))}
              <label className="lb" style={{ marginTop: 10, maxWidth: 320 }}>নতুন বিভাগ যোগ<select name="addKind" defaultValue=""><option value="">—</option>{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
              <div style={{ marginTop: 10 }}><SubmitButton>সেভ করুন</SubmitButton></div>
            </form>
          </details>
        )}

        {p.sections.map((s) => {
          const list = items.filter((i) => i.sectionId === s.id);
          const pick = bank.filter((q) => q.kind === s.kind);
          return (
            <div key={s.id} className="card" id={`s-${s.id}`}>
              <div className="qp-sec-h">
                <h2 style={{ margin: 0 }}>{s.title}</h2>
                <span className="sm mute">{bn(list.length)}টি প্রশ্ন{s.answer ? ` · যেকোনো ${bn(s.answer)}টি` : ''} · নম্বর {bn(sectionMarks(s, list.map((i) => i.marks)))}</span>
              </div>
              {s.note && <p className="sm mute" style={{ margin: '4px 0 0' }}>{s.note}</p>}
              <div className={qpFontClass}>
                {list.map((it, i) => (
                  <div key={it.id} className="qp-item" id={`i-${it.id}`}>
                    {sp.edit === it.id && editable ? (
                      <form action={editItem.bind(null, slug, p.id, it.id)} style={{ gridColumn: '1 / -1' }}>
                        <QuestionFields kind={it.kind} body={it.body} marks={it.marks} showChapter={false} />
                        <div className="row" style={{ marginTop: 8 }}>
                          {it.questionId && <label className="sm"><input type="checkbox" name="alsoBank" defaultChecked /> প্রশ্নব্যাংকেও বদলাও</label>}
                          <SubmitButton>সেভ করুন</SubmitButton>
                          <Link className="btn" href={`${here}#i-${it.id}`}>বাতিল</Link>
                        </div>
                      </form>
                    ) : <>
                      <QuestionView no={i + 1} kind={it.kind} body={it.body} marks={it.marks} showAnswer />
                      {editable && (
                        <div className="tools">
                          <form action={moveItem.bind(null, slug, p.id, it.id, 'up')}><button className="btn" disabled={i === 0} aria-label="ওপরে">↑</button></form>
                          <form action={moveItem.bind(null, slug, p.id, it.id, 'down')}><button className="btn" disabled={i === list.length - 1} aria-label="নিচে">↓</button></form>
                          <Link className="btn" href={`${here}?edit=${it.id}#i-${it.id}`}>সম্পাদনা</Link>
                          <form action={moveItem.bind(null, slug, p.id, it.id, 'remove')}><button className="btn s">সরান</button></form>
                        </div>
                      )}
                    </>}
                  </div>
                ))}
              </div>
              {!list.length && <p className="empty">এই বিভাগে এখনো প্রশ্ন নেই।</p>}

              {editable && <>
                <details style={{ marginTop: 10 }} open={sp.add === `bank-${s.id}`}>
                  <summary style={{ cursor: 'pointer', color: 'var(--acc)' }}>প্রশ্নব্যাংক থেকে যোগ করুন ({bn(pick.length)}টি {KIND_LABEL[s.kind]} প্রশ্ন আছে)</summary>
                  {!pick.length ? <p className="sm mute">এই বিষয়ের ব্যাংকে এ ধরনের নতুন প্রশ্ন নেই। নিচে সরাসরি লিখুন, অথবা <Link href={`${base}/bank?sub=${p.subjectId}&add=${s.kind}#form`}>প্রশ্নব্যাংকে যোগ করুন</Link>।</p> : (
                    <form action={addFromBank.bind(null, slug, p.id, s.id)}>
                      <div className="qp-bank">
                        {pick.map((q) => (
                          <label key={q.id}><input type="checkbox" name="q" value={q.id} /><span><span dir="auto">{preview(q.kind, q.body)}</span> <small className="mute">· {bn(q.marks)} নম্বর{q.chapter ? ` · ${q.chapter}` : ''}</small></span></label>
                        ))}
                      </div>
                      <SubmitButton>টিক দেওয়াগুলো যোগ করুন</SubmitButton>
                    </form>
                  )}
                </details>
                <details style={{ marginTop: 8 }} open={sp.add === s.id}>
                  <summary style={{ cursor: 'pointer', color: 'var(--acc)' }}>নতুন {KIND_LABEL[s.kind]} প্রশ্ন লিখুন</summary>
                  <form action={addNew.bind(null, slug, p.id, s.id)} style={{ marginTop: 8 }}>
                    <QuestionFields kind={s.kind} />
                    <p className="sm mute">লেখা প্রশ্নটি প্রশ্নব্যাংকেও জমা থাকবে, পরে আবার ব্যবহার করা যাবে।</p>
                    <SubmitButton>যোগ করুন</SubmitButton>
                  </form>
                </details>
              </>}
            </div>
          );
        })}

        <div className="card">
          <h2>দেখা ও প্রিন্ট</h2>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Link className="btn p" href={`${here}/print`}>পুরো প্রশ্নপত্র{mcqCount && p.sets > 1 ? ' (সেট ক)' : ''}</Link>
            {mcqCount > 0 && p.sets > 1 && SET_NAMES.slice(1, p.sets).map((n, i) => <Link key={n} className="btn" href={`${here}/print?set=${i + 1}`}>সেট {n}</Link>)}
            {mcqCount > 0 && <Link className="btn" href={`${here}/print?part=mcq&all=1`}>শুধু MCQ{p.sets > 1 ? ' — সব সেট' : ''}</Link>}
            {items.some((i) => i.kind !== 'mcq') && mcqCount > 0 && <Link className="btn" href={`${here}/print?part=cq`}>MCQ ছাড়া অংশ</Link>}
            <Link className="btn" href={`${here}/print?key=1`}>উত্তরমালা</Link>
          </div>
          {(admin || p.status === 'draft') && p.status !== 'final' && (
            <form action={deletePaper.bind(null, slug, p.id)} style={{ marginTop: 14 }}>
              <SubmitButton className="btn s">প্রশ্নপত্রটি মুছুন</SubmitButton> <span className="sm mute">প্রশ্নব্যাংকের প্রশ্ন মুছবে না।</span>
            </form>
          )}
        </div>
      </main>
    </>
  );
}
