import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { QuestionView } from '@/components/QuestionView';
import '@/components/qpaper.css';
import { instBase } from '@/lib/paths';
import { answerKey, bnNum, mcqSet, SET_NAMES, sectionMarks, type McqBody, type QSection, type TextBody } from '@/lib/qpaper';
import { loadPaper, type Item } from '@/lib/qpaper-server';
import { qpFontClass } from '@/lib/qp-fonts';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'প্রশ্নপত্র — প্রিন্ট' };

/**
 * ?set=০–৩ (MCQ সেট), ?part=mcq|cq (শুধু MCQ / MCQ ছাড়া), ?all=1 (MCQ-এর সব সেট একসাথে), ?key=1 (উত্তরমালা)
 */
export default async function PrintPaper({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ set?: string; part?: string; all?: string; key?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const { p, items, cls, sub, exam } = await loadPaper(ctx, id);
  const inst = ctx.inst;
  const part = sp.part === 'mcq' || sp.part === 'cq' ? sp.part : 'all';
  const hasMcq = items.some((i) => i.kind === 'mcq');
  const setNo = Math.min(p.sets - 1, Math.max(0, Number(sp.set) || 0));
  const here = `${instBase(slug)}/admin/questions/${p.id}`;
  const secs = p.sections.filter((s) => part === 'all' || (part === 'mcq' ? s.kind === 'mcq' : s.kind !== 'mcq'));
  const marksOf = (list: QSection[]) => list.reduce((a, s) => a + sectionMarks(s, items.filter((i) => i.sectionId === s.id).map((i) => i.marks)), 0);
  const full = part === 'all' ? p.fullMarks : marksOf(secs);
  const sectionItems = (s: QSection) => items.filter((i) => i.sectionId === s.id);
  const mcqFor = (s: QSection, n: number) => mcqSet(sectionItems(s).map((i) => ({ id: i.id, body: i.body as McqBody })), p.seed + s.id.length, n, p.shuffleOptions);

  const Head = ({ set }: { set: number | null }) => (
    <div className="qp-head">
      <h1>{inst.name}</h1>
      {inst.address && <div className="sm">{inst.address}</div>}
      <div className="t">{p.title}{exam && exam.name !== p.title ? ` — ${exam.name}` : ''}</div>
      <div className="t" style={{ fontWeight: 600 }}>শ্রেণি: {cls} &nbsp;·&nbsp; বিষয়: {sub}
        {part === 'mcq' && ' (বহুনির্বাচনী)'}{part === 'cq' && hasMcq && ' (সৃজনশীল / লিখিত)'}
        {set !== null && p.sets > 1 && <span className="qp-set">সেট: {SET_NAMES[set]}</span>}
      </div>
      <div className="meta"><span>সময়: {p.duration ? bnNum(p.duration) : '—'}</span><span>পূর্ণমান: {bnNum(full)}</span></div>
    </div>
  );

  const Sections = ({ set }: { set: number }) => <>
    {secs.map((s) => {
      const list = sectionItems(s);
      if (!list.length) return null;
      const m = sectionMarks(s, list.map((i) => i.marks));
      return (
        <section key={s.id}>
          <div className="qp-sec"><b>{s.title}<small>{s.note}{s.answer ? `${s.note ? ' — ' : ''}যেকোনো ${bnNum(s.answer)}টি প্রশ্নের উত্তর দাও।` : ''}</small></b><b>{bnNum(m)}</b></div>
          {s.kind === 'mcq' ? (
            <div className="qp-cols">
              {mcqFor(s, set).map((q, i) => <QuestionView key={q.id} no={i + 1} kind="mcq" body={{ q: q.q, opts: q.opts, ans: q.ans }} marks={1} />)}
            </div>
          ) : list.map((it: Item, i) => <QuestionView key={it.id} no={i + 1} kind={it.kind} body={it.body} marks={it.marks} />)}
        </section>
      );
    })}
  </>;

  const Paper = ({ set }: { set: number | null }) => (
    <div className="qp-paper">
      <Head set={set} />
      {p.instructions && <p className="qp-ins" dir="auto">{p.instructions}</p>}
      <Sections set={set ?? 0} />
      {!items.length && <p className="empty">প্রশ্নপত্রে এখনো কোনো প্রশ্ন নেই।</p>}
    </div>
  );

  const mcqSecs = p.sections.filter((s) => s.kind === 'mcq' && sectionItems(s).length);
  const textAns = items.filter((i) => i.kind !== 'mcq' && i.kind !== 'creative' && (i.body as TextBody).ans);

  return (
    <>
      <PageHead title={p.title} sub={`${cls} · ${sub}${p.status !== 'final' ? ' · খসড়া (চূড়ান্ত হয়নি)' : ''}`}>
        <Link className="btn" href={here}>← সম্পাদনা</Link>
        <PrintButton fileName={`question-${sub}-${sp.key ? 'key' : SET_NAMES[setNo]}`} />
      </PageHead>
      <main className="page">
        <div className="card noprint row" style={{ flexWrap: 'wrap' }}>
          <Link className={'btn' + (!sp.key && part === 'all' && setNo === 0 ? ' p' : '')} href={`${here}/print`}>পুরো প্রশ্নপত্র{p.sets > 1 && hasMcq ? ' (সেট ক)' : ''}</Link>
          {hasMcq && p.sets > 1 && SET_NAMES.slice(1, p.sets).map((n, i) => (
            <Link key={n} className={'btn' + (!sp.key && part === 'all' && setNo === i + 1 ? ' p' : '')} href={`${here}/print?set=${i + 1}`}>সেট {n}</Link>
          ))}
          {hasMcq && <Link className={'btn' + (part === 'mcq' ? ' p' : '')} href={`${here}/print?part=mcq&all=1`}>শুধু MCQ{p.sets > 1 ? ' — সব সেট' : ''}</Link>}
          {hasMcq && items.some((i) => i.kind !== 'mcq') && <Link className={'btn' + (part === 'cq' ? ' p' : '')} href={`${here}/print?part=cq`}>MCQ ছাড়া অংশ</Link>}
          <Link className={'btn' + (sp.key ? ' p' : '')} href={`${here}/print?key=1`}>উত্তরমালা</Link>
          <span className="sm mute">প্রিন্টের সময় "Background graphics" চালু, কাগজ A4, স্কেল 100%।</span>
        </div>

        <div className={qpFontClass}>
          {sp.key ? (
            <div className="qp-paper">
              <Head set={null} />
              <h2 style={{ textAlign: 'center', margin: '4px 0 10px' }}>উত্তরমালা — গোপনীয়</h2>
              {!mcqSecs.length && !textAns.length && <p className="empty">উত্তরমালায় দেখানোর মতো MCQ বা উত্তর-সংকেত নেই।</p>}
              {mcqSecs.map((s) => (
                <div key={s.id} style={{ marginBottom: 14 }}>
                  <h3 style={{ margin: '6px 0' }}>{s.title}</h3>
                  {Array.from({ length: p.sets }, (_, n) => {
                    const key = answerKey(mcqFor(s, n));
                    const rows = Array.from({ length: Math.ceil(key.length / 10) }, (_, r) => key.slice(r * 10, r * 10 + 10));
                    return (
                      <table key={n} className="qp-key" style={{ marginBottom: 8 }}>
                        <tbody>
                          {p.sets > 1 && <tr><th colSpan={20} style={{ textAlign: 'start' }}>সেট {SET_NAMES[n]}</th></tr>}
                          {rows.map((r, ri) => (
                            <tr key={ri}>{r.map((k) => <td key={k.no}>{bnNum(k.no)} — <b>{k.letter}</b></td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    );
                  })}
                </div>
              ))}
              {textAns.length > 0 && <>
                <h3>লিখিত প্রশ্নের উত্তর-সংকেত</h3>
                {p.sections.map((s) => sectionItems(s).map((it, i) => (it.body as TextBody).ans
                  ? <p key={it.id} dir="auto" style={{ margin: '3px 0' }}><b>{s.title.split(':')[0]} — {bnNum(i + 1)}।</b> {(it.body as TextBody).ans}</p> : null))}
              </>}
            </div>
          ) : part === 'mcq' && sp.all && p.sets > 1 ? (
            Array.from({ length: p.sets }, (_, n) => <div key={n} className={n ? 'qp-break' : ''} style={{ marginBottom: 16 }}><Paper set={n} /></div>)
          ) : (
            <Paper set={hasMcq && part !== 'cq' ? setNo : null} />
          )}
        </div>
      </main>
    </>
  );
}
