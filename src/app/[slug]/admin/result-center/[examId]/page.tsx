import { and, asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { exams, subjects, users } from '@/db/schema';
import { resultAudit, resultRecords, resultSubmissions } from '@/db/schema-results';
import { PageHead } from '@/components/PageHead';
import { ResultNav } from '@/components/ResultNav';
import '@/components/result-settings.css';
import { SubmitButton } from '@/components/SubmitButton';
import { allowedSections } from '@/lib/attendance';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { canMark, markPermissions } from '@/lib/permissions';
import { getSettings, STATUS_LABEL, STATUS_ORDER } from '@/lib/result-center';
import { requireMember } from '@/lib/tenant';
import { changeStatus, enableExam, recomputeAll, reopenSubmission } from '../actions';

export const metadata = { title: 'ফলাফল কেন্দ্র — সারসংক্ষেপ' };

const ACTION_LABEL: Record<string, string> = {
  enable: 'ফলাফল কেন্দ্র চালু', settings: 'নিয়ম বদল', 'subject-rules': 'বিষয়ের নিয়ম বদল', 'optional-choices': '৪র্থ বিষয় নির্ধারণ',
  status: 'অবস্থা বদল', recompute: 'নতুন করে হিসাব', reopen: 'জমা খুলে দেওয়া', marks: 'নম্বর এন্ট্রি', 'marks-admin': 'অ্যাডমিনের সংশোধন',
  import: 'Excel থেকে নম্বর', submit: 'নম্বর জমা', 're-evaluation': 'পুনঃনিরীক্ষণে নম্বর বদল', review: 'পুনঃনিরীক্ষণের নিষ্পত্তি',
};

export default async function ExamOverview({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const { inst, role } = ctx;
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  const s = await getSettings(inst.id, ex.id);
  if (!s) {
    return (
      <>
        <PageHead title={`ফলাফল কেন্দ্র — ${ex.name}`} />
        <main className="page">
          {sp.e && <p className="alert bad">{sp.e}</p>}
          <p className="alert">এই পরীক্ষায় ফলাফল কেন্দ্র এখনো চালু হয়নি।</p>
          {role === 'admin' && <form action={enableExam.bind(null, slug, ex.id)}><SubmitButton>চালু করুন</SubmitButton></form>}
        </main>
      </>
    );
  }

  const [recs, subs, subm, secs, perm, log] = await Promise.all([
    db.select({ studentId: resultRecords.studentId, sectionId: resultRecords.sectionId, status: resultRecords.status, detail: resultRecords.detail })
      .from(resultRecords).where(eq(resultRecords.examId, ex.id)),
    db.query.subjects.findMany({ where: eq(subjects.institutionId, inst.id), orderBy: asc(subjects.sortOrder) }),
    db.select().from(resultSubmissions).where(eq(resultSubmissions.examId, ex.id)),
    allowedSections(ctx),
    markPermissions(ctx),
    db.select({ a: resultAudit, who: users.name }).from(resultAudit).leftJoin(users, eq(users.id, resultAudit.userId))
      .where(eq(resultAudit.examId, ex.id)).orderBy(desc(resultAudit.createdAt)).limit(40),
  ]);

  // শাখা × বিষয়: কতজনের নম্বর পুরো
  const cell = new Map<string, { done: number; all: number }>();
  for (const r of recs) for (const d of r.detail) {
    const k = `${r.sectionId}|${d.subjectId}`;
    const c = cell.get(k) ?? { done: 0, all: 0 };
    c.all++; if (d.total != null) c.done++;
    cell.set(k, c);
  }
  const submitted = new Set(subm.map((x) => `${x.sectionId}|${x.subjectId}`));
  const counts = { passed: 0, failed: 0, incomplete: 0 };
  recs.forEach((r) => { counts[r.status]++; });
  const stepIdx = STATUS_ORDER.indexOf(s.status);
  const classIds = [...new Set(secs.map((x) => x.classId))];

  return (
    <>
      <PageHead title={`ফলাফল কেন্দ্র — ${ex.name}`} sub={STATUS_LABEL[s.status]}>
        <Link className="btn" href={`${instBase(slug)}/admin/result-center`}>← সব পরীক্ষা</Link>
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="" admin={role === 'admin'} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="card">
          <h2>অনুমোদনের ধাপ</h2>
          <ol className="row" style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', gap: 8 }}>
            {STATUS_ORDER.map((k, i) => (
              <li key={k} className="chip" style={i === stepIdx ? { background: 'var(--acc, #1240e0)', color: '#fff' } : i < stepIdx ? { opacity: 0.75 } : { opacity: 0.45 }}>
                {bn(i + 1)}. {STATUS_LABEL[k]}{i < stepIdx ? ' ✓' : ''}
              </li>
            ))}
          </ol>
          {role === 'admin' ? (
            <div className="row" style={{ alignItems: 'flex-end' }}>
              {s.status === 'entry' && (
                <form action={changeStatus.bind(null, slug, ex.id, 'review')}><SubmitButton>যাচাইয়ে পাঠান</SubmitButton></form>
              )}
              {s.status === 'review' && (
                <form action={changeStatus.bind(null, slug, ex.id, 'approved')} className="row">
                  <label className="sm"><input type="checkbox" name="force" value="1" /> অসম্পূর্ণ থাকলেও</label>
                  <SubmitButton>অনুমোদন করুন</SubmitButton>
                </form>
              )}
              {s.status === 'approved' && (
                <form action={changeStatus.bind(null, slug, ex.id, 'published')}><SubmitButton>ফলাফল প্রকাশ করুন</SubmitButton></form>
              )}
              {s.status !== 'entry' && (
                <form action={changeStatus.bind(null, slug, ex.id, s.status === 'published' ? 'approved' : 'entry')} className="row" style={{ alignItems: 'flex-end' }}>
                  <label className="lb">কারণ (অডিটে থাকবে)<input name="reason" required minLength={3} placeholder="যেমন গণিতের নম্বর সংশোধন" /></label>
                  <SubmitButton className="btn">{s.status === 'published' ? 'প্রকাশ বাতিল' : 'এন্ট্রিতে ফেরত দিন'}</SubmitButton>
                </form>
              )}
              {s.status !== 'published' && (
                <form action={recomputeAll.bind(null, slug, ex.id)}><SubmitButton className="btn">নতুন করে হিসাব</SubmitButton></form>
              )}
            </div>
          ) : <p className="sm mute">ধাপ বদলান অ্যাডমিন। আপনি "নম্বর এন্ট্রি" থেকে নিজের বিষয়ের নম্বর দিয়ে "জমা" দিন।</p>}
          <p className="sm mute">
            এন্ট্রি চলাকালে শিক্ষক নিজের বিষয়ে নম্বর দেন ও জমা দেন · যাচাইয়ের সময় শুধু অ্যাডমিন সংশোধন করেন · অনুমোদনের পর নম্বর বন্ধ ·
            প্রকাশের পর বদল শুধু পুনঃনিরীক্ষণের মাধ্যমে।
          </p>
        </div>

        <div className="tiles">
          <div className="tile hi"><span>উত্তীর্ণ</span><b>{bn(counts.passed)}</b></div>
          <div className="tile"><span>অকৃতকার্য</span><b className="bad">{bn(counts.failed)}</b></div>
          <div className="tile"><span>নম্বর অসম্পূর্ণ</span><b className="warn">{bn(counts.incomplete)}</b></div>
        </div>

        <div className="card">
          <div className="es-head">
            <h2>নম্বর এন্ট্রির অবস্থা</h2>
            <div className="es-legend">
              <span><i className="es-dot done" />সম্পূর্ণ</span>
              <span><i className="es-dot part" />চলছে</span>
              <span><i className="es-dot none" />শুরু হয়নি</span>
              <span><i className="es-dot sub" />জমা দেওয়া</span>
            </div>
          </div>
          <div className="es-list">
            {classIds.flatMap((cid) => {
              const cs = secs.filter((x) => x.classId === cid);
              return cs.map((sec) => {
                const csubs = subs.filter((x) => x.classId === cid && canMark(perm, sec.id, x.id));
                if (!csubs.length) return null;
                const st = csubs.map((x) => {
                  const c = cell.get(`${sec.id}|${x.id}`) ?? { done: 0, all: 0 };
                  const sub = submitted.has(`${sec.id}|${x.id}`);
                  const state = sub ? 'sub' : c.all && c.done === c.all ? 'done' : c.done ? 'part' : 'none';
                  return { x, c, sub, state };
                });
                const finished = st.filter((t) => t.state === 'done' || t.state === 'sub').length;
                const pct = Math.round((finished / st.length) * 100);
                return (
                  <div key={sec.id} className="es-row">
                    <div className="es-cls">
                      <b>{sec.label}</b>
                      <small>{bn(finished)}/{bn(st.length)} বিষয় সম্পূর্ণ</small>
                      <div className="es-bar" aria-label={`${bn(pct)}% সম্পূর্ণ`}><i style={{ width: `${pct}%` }} /></div>
                    </div>
                    <div className="es-subs">
                      {st.map(({ x, c, sub, state }) => (
                        <div key={x.id} className={`es-sub ${state}`}>
                          <Link href={`${base}/entry?s=${sec.id}&sub=${x.id}`} title="নম্বর এন্ট্রি">
                            <span className="nm" title={x.name}>{x.name}</span>
                            <span className="ct">{c.all ? `${bn(c.done)}/${bn(c.all)}` : '—'}{sub ? ' ✓' : ''}</span>
                          </Link>
                          {sub && role === 'admin' && s.status === 'entry' && (
                            <form action={reopenSubmission.bind(null, slug, ex.id, sec.id, x.id)}>
                              <button className="es-open" title="শিক্ষকের জন্য আবার খুলুন">খুলুন</button>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              });
            })}
          </div>
          {!secs.length && <p className="empty">আপনার কোনো শাখা বরাদ্দ নেই।</p>}
          {secs.length > 0 && !recs.length && <p className="mute sm" style={{ marginTop: 10 }}>এখনো কোনো নম্বর বা শিক্ষার্থীর হিসাব নেই — শিক্ষার্থী যোগ থাকলে "নতুন করে হিসাব" চাপুন, তারপর বিষয়ের নামে ক্লিক করে নম্বর দিন।</p>}
        </div>

        {role === 'admin' && (
          <div className="card scroll">
            <h2>অডিট লগ (সর্বশেষ ৪০)</h2>
            {log.length ? (
              <table style={{ fontSize: 14 }}>
                <thead><tr><th>সময়</th><th>কে</th><th>কাজ</th><th>বিস্তারিত</th></tr></thead>
                <tbody>
                  {log.map(({ a, who }) => (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{bn(a.createdAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'short', timeStyle: 'short' }))}</td>
                      <td>{who ?? '—'}</td>
                      <td>{ACTION_LABEL[a.action] ?? a.action}</td>
                      <td className="sm">{auditText(a)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="empty">এখনো কিছু নেই।</p>}
          </div>
        )}
      </main>
    </>
  );
}

function auditText(a: typeof resultAudit.$inferSelect) {
  const d = a.detail as Record<string, unknown>;
  const parts: string[] = [];
  if (a.action === 'status') parts.push(`${STATUS_LABEL[d.from as keyof typeof STATUS_LABEL] ?? d.from} → ${STATUS_LABEL[d.to as keyof typeof STATUS_LABEL] ?? d.to}`);
  if (typeof d.subject === 'string') parts.push(d.subject);
  if (typeof d.count === 'number') parts.push(`${bn(d.count)}টি ঘর`);
  const ch = d.changes as { roll: number; part: string; from: string; to: string }[] | undefined;
  if (ch?.length) parts.push(ch.slice(0, 4).map((c) => `রোল ${bn(c.roll)}${c.part !== 'total' ? ` ${c.part}` : ''}: ${c.from || '—'}→${c.to || '—'}`).join(', ') + (ch.length > 4 ? ' …' : ''));
  if (typeof d.imported === 'number') parts.push(`আগের ${bn(d.imported)}টি নম্বর আনা`);
  if (a.action === 'review') parts.push(`${d.status === 'changed' ? 'বদলেছে' : d.status === 'unchanged' ? 'অপরিবর্তিত' : 'বাতিল'}${d.oldTotal != null ? ` (${bn(String(d.oldTotal))}→${bn(String(d.newTotal ?? ''))})` : ''}`);
  if (a.note) parts.push(`কারণ: ${a.note}`);
  return parts.join(' · ');
}
