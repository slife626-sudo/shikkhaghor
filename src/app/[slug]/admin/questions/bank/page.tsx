import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { qbQuestions } from '@/db/schema-questions';
import { PageHead } from '@/components/PageHead';
import { QuestionFields } from '@/components/QuestionFields';
import { QuestionView } from '@/components/QuestionView';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/qpaper.css';
import { missingTables, QUESTION_TABLES } from '@/lib/db-ready';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { isKind, KIND_LABEL, KINDS, type QKind } from '@/lib/qpaper';
import { allowedSubjects, subjectOptions } from '@/lib/qpaper-server';
import { requireMember } from '@/lib/tenant';
import { deleteQuestion, saveQuestion } from '../actions';

export const metadata = { title: 'প্রশ্নব্যাংক' };

const MSG: Record<string, string> = { added: 'প্রশ্ন যোগ হয়েছে।', updated: 'প্রশ্ন সেভ হয়েছে।', deleted: 'প্রশ্ন ব্যাংক থেকে মুছে ফেলা হয়েছে।' };

export default async function Bank({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sub?: string; kind?: string; q?: string; ch?: string; edit?: string; add?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const missing = await missingTables(QUESTION_TABLES);
  if (missing.length) return <SetupNeeded title="প্রশ্নব্যাংক" file="neon-update-10.sql" missing={missing} />;
  const allowed = await allowedSubjects(ctx);
  const subs = await subjectOptions(ctx, allowed);
  const sub = subs.find((s) => s.id === sp.sub) ?? subs[0];
  const kind: QKind | '' = isKind(sp.kind) ? sp.kind : '';
  const q = (sp.q ?? '').trim().slice(0, 80);
  const ch = (sp.ch ?? '').trim().slice(0, 80);
  const base = `${instBase(slug)}/admin/questions/bank`;
  const qs = new URLSearchParams({ ...(sub ? { sub: sub.id } : {}), ...(kind ? { kind } : {}), ...(q ? { q } : {}), ...(ch ? { ch } : {}) });
  const here = `${base}?${qs}`;

  const [list, chapters, editing] = sub ? await Promise.all([
    db.select().from(qbQuestions).where(and(
      eq(qbQuestions.institutionId, ctx.inst.id), eq(qbQuestions.subjectId, sub.id),
      kind ? eq(qbQuestions.kind, kind) : undefined, ch ? eq(qbQuestions.chapter, ch) : undefined,
      q ? ilike(sql`${qbQuestions.body}::text`, `%${q}%`) : undefined,
    )).orderBy(desc(qbQuestions.updatedAt)).limit(300),
    db.selectDistinct({ c: qbQuestions.chapter }).from(qbQuestions).where(and(eq(qbQuestions.institutionId, ctx.inst.id), eq(qbQuestions.subjectId, sub.id))),
    sp.edit ? db.select().from(qbQuestions).where(and(eq(qbQuestions.id, sp.edit), eq(qbQuestions.institutionId, ctx.inst.id), inArray(qbQuestions.subjectId, subs.map((s) => s.id)))) : Promise.resolve([]),
  ]) : [[], [], []];
  const ed = editing[0];
  const addKind: QKind = isKind(sp.add) ? sp.add : kind || 'creative';
  const counts = new Map<string, number>();
  list.forEach((x) => counts.set(x.kind, (counts.get(x.kind) ?? 0) + 1));

  return (
    <>
      <PageHead title="প্রশ্নব্যাংক" sub={sub ? `${sub.className} · ${sub.name} · ${bn(list.length)}টি প্রশ্ন` : ''}>
        <Link className="btn" href={`${instBase(slug)}/admin/questions`}>← প্রশ্নপত্র</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {sp.ok && MSG[sp.ok] && <p className="alert ok">{MSG[sp.ok]}</p>}
        {!sub ? <p className="alert">{ctx.role === 'admin' ? 'একাডেমিক সেটআপে আগে বিষয় যোগ করুন।' : 'আপনাকে এখনো কোনো বিষয় বরাদ্দ করা হয়নি।'}</p> : <>
          <form className="card fg" action={base}>
            <label>শ্রেণি ও বিষয়<select name="sub" defaultValue={sub.id}>{subs.map((s) => <option key={s.id} value={s.id}>{s.className} · {s.name}</option>)}</select></label>
            <label>ধরন<select name="kind" defaultValue={kind}><option value="">সব ধরন</option>{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
            <label>অধ্যায়<select name="ch" defaultValue={ch}><option value="">সব অধ্যায়</option>{chapters.filter((c) => c.c).map((c) => <option key={c.c!} value={c.c!}>{c.c}</option>)}</select></label>
            <label>খুঁজুন<input name="q" defaultValue={q} placeholder="প্রশ্নের কোনো শব্দ" /></label>
            <div style={{ alignSelf: 'end' }}><button className="btn">দেখুন</button></div>
          </form>

          <div className="card" id="form">
            <h2>{ed ? 'প্রশ্ন সম্পাদনা' : 'নতুন প্রশ্ন যোগ করুন'}</h2>
            {!ed && (
              <div className="row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                {KINDS.map((k) => (
                  <Link key={k.key} className={'btn' + (k.key === addKind ? ' p' : '')} href={`${base}?${new URLSearchParams({ ...Object.fromEntries(qs), add: k.key })}#form`}>{k.label}</Link>
                ))}
              </div>
            )}
            <form action={saveQuestion.bind(null, slug, `${here}${ed ? '' : `&add=${addKind}`}#form`)}>
              <input type="hidden" name="kind" value={ed?.kind ?? addKind} />
              <input type="hidden" name="subjectId" value={ed?.subjectId ?? sub.id} />
              {ed && <input type="hidden" name="id" value={ed.id} />}
              <QuestionFields kind={ed?.kind ?? addKind} body={ed?.body} marks={ed?.marks} chapter={ed?.chapter ?? (ch || null)} />
              <div className="row" style={{ marginTop: 10 }}>
                <SubmitButton>{ed ? 'সেভ করুন' : 'ব্যাংকে যোগ করুন'}</SubmitButton>
                {ed && <Link className="btn" href={here}>বাতিল</Link>}
              </div>
            </form>
          </div>

          <div className="card">
            <h2>প্রশ্ন ({bn(list.length)}টি{kind ? ` · ${KIND_LABEL[kind]}` : ''})</h2>
            {!kind && list.length > 0 && <p className="sm mute">{KINDS.filter((k) => counts.get(k.key)).map((k) => `${k.label} ${bn(counts.get(k.key)!)}`).join(' · ')}</p>}
            {!list.length ? <p className="empty">এখনো কোনো প্রশ্ন নেই।</p> : list.map((x, i) => (
              <div key={x.id} className="qp-item">
                <div>
                  <p className="sm mute" style={{ margin: '0 0 4px' }}>{KIND_LABEL[x.kind]} · {bn(x.marks)} নম্বর{x.chapter ? ` · ${x.chapter}` : ''}</p>
                  <QuestionView no={i + 1} kind={x.kind} body={x.body} marks={x.marks} showAnswer />
                </div>
                <div className="tools">
                  <Link className="btn" href={`${here}&edit=${x.id}#form`}>সম্পাদনা</Link>
                  {(ctx.role === 'admin' || x.createdBy === ctx.session.uid) && (
                    <form action={deleteQuestion.bind(null, slug, here, x.id)}><SubmitButton className="btn s">মুছুন</SubmitButton></form>
                  )}
                </div>
              </div>
            ))}
            <p className="sm mute">মুছলে শুধু ব্যাংক থেকে যায় — যে প্রশ্নপত্রে আগে যোগ হয়েছে সেখানে থেকে যায়। একই বিষয়ের শিক্ষকরা একে অন্যের প্রশ্ন দেখে প্রশ্নপত্রে নিতে পারেন।</p>
          </div>
        </>}
      </main>
    </>
  );
}
