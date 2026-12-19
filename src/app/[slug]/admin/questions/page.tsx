import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, exams, subjects, users } from '@/db/schema';
import { qpItems, qpPapers } from '@/db/schema-questions';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import { missingTables, QUESTION_TABLES } from '@/lib/db-ready';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { allowedSubjects, STATUS_LABEL, subjectOptions } from '@/lib/qpaper-server';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { createPaper } from './actions';

export const metadata = { title: 'প্রশ্নপত্র' };

const MSG: Record<string, string> = { deleted: 'প্রশ্নপত্র মুছে ফেলা হয়েছে।' };

export default async function Papers({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; sub?: string; st?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const missing = await missingTables(QUESTION_TABLES);
  if (missing.length) return <SetupNeeded title="প্রশ্নপত্র" file="neon-update-10.sql" missing={missing} />;
  const { inst, role, session } = ctx;
  const allowed = await allowedSubjects(ctx);
  const [subs, year] = await Promise.all([subjectOptions(ctx, allowed), getCurrentYear(inst.id)]);
  const exs = year ? await db.select({ id: exams.id, name: exams.name }).from(exams).where(and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id))).orderBy(desc(exams.createdAt)) : [];
  const subName = new Map(subs.map((s) => [s.id, `${s.className} · ${s.name}`]));
  const st = ['draft', 'submitted', 'final'].includes(sp.st ?? '') ? sp.st! : '';

  // গোপনীয়তা: শিক্ষক শুধু নিজের তৈরি প্রশ্নপত্র দেখেন
  const papers = await db.select({
    p: qpPapers, by: users.name, exam: exams.name,
    n: sql<number>`(select count(*) from ${qpItems} where ${qpItems.paperId} = ${qpPapers.id})`.mapWith(Number),
  }).from(qpPapers).leftJoin(users, eq(users.id, qpPapers.createdBy)).leftJoin(exams, eq(exams.id, qpPapers.examId))
    .where(and(
      eq(qpPapers.institutionId, inst.id),
      role === 'admin' ? undefined : eq(qpPapers.createdBy, session.uid),
      sp.sub ? eq(qpPapers.subjectId, sp.sub) : undefined,
      st ? eq(qpPapers.status, st as 'draft') : undefined,
    )).orderBy(desc(qpPapers.updatedAt)).limit(300);
  // বিষয়ের নাম — নিষ্ক্রিয় শ্রেণির পুরোনো প্রশ্নপত্রও দেখাতে
  const missingSub = [...new Set(papers.map((x) => x.p.subjectId).filter((id) => !subName.has(id)))];
  if (missingSub.length) {
    const more = await db.select({ id: subjects.id, s: subjects.name, c: classes.name }).from(subjects)
      .innerJoin(classes, eq(classes.id, subjects.classId)).where(inArray(subjects.id, missingSub));
    more.forEach((r) => subName.set(r.id, `${r.c} · ${r.s}`));
  }
  const base = `${instBase(slug)}/admin/questions`;

  return (
    <>
      <PageHead title="প্রশ্নপত্র" sub={role === 'admin' ? `${bn(papers.length)}টি প্রশ্নপত্র` : 'আপনার তৈরি প্রশ্নপত্র'}>
        <Link className="btn" href={`${base}/bank`}>প্রশ্নব্যাংক</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {sp.ok && MSG[sp.ok] && <p className="alert ok">{MSG[sp.ok]}</p>}

        {!subs.length ? (
          <p className="alert">{role === 'admin' ? 'একাডেমিক সেটআপে আগে বিষয় যোগ করুন।' : 'আপনাকে এখনো কোনো বিষয় বরাদ্দ করা হয়নি — অ্যাডমিন শিক্ষক বরাদ্দ থেকে বিষয় দিলে প্রশ্নপত্র তৈরি করতে পারবেন।'}</p>
        ) : (
          <form className="card" action={createPaper.bind(null, slug)}>
            <h2>নতুন প্রশ্নপত্র</h2>
            <div className="fg">
              <label>শ্রেণি ও বিষয় *<select name="subjectId" required defaultValue="">
                <option value="" disabled>বাছাই করুন</option>
                {subs.map((s) => <option key={s.id} value={s.id}>{s.className} · {s.name} ({bn(s.fullMarks)})</option>)}
              </select></label>
              <label>পরীক্ষা<select name="examId" defaultValue="">
                <option value="">— (পরে বাছাই)</option>
                {exs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select></label>
              <label>শিরোনাম<input name="title" placeholder="ফাঁকা = পরীক্ষার নাম" /></label>
              <label>পূর্ণমান<input name="fullMarks" inputMode="decimal" placeholder="ফাঁকা = বিষয়ের পূর্ণমান" /></label>
              <label>সময়<input name="duration" placeholder="যেমন ৩ ঘণ্টা" /></label>
            </div>
            <p className="sm mute">তৈরি হলে আগে থেকে দুটি বিভাগ থাকে — সৃজনশীল আর বহুনির্বাচনী। দরকার মতো বিভাগ যোগ বা বাদ দিতে পারবেন।</p>
            <SubmitButton>তৈরি করুন</SubmitButton>
          </form>
        )}

        <div className="card">
          <form className="row" action={base} style={{ marginBottom: 8 }}>
            <label className="lb">বিষয়<select name="sub" defaultValue={sp.sub ?? ''}>
              <option value="">সব বিষয়</option>
              {subs.map((s) => <option key={s.id} value={s.id}>{s.className} · {s.name}</option>)}
            </select></label>
            <label className="lb">অবস্থা<select name="st" defaultValue={st}>
              <option value="">সব</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
            <button className="btn">দেখুন</button>
          </form>
          {!papers.length ? <p className="empty">কোনো প্রশ্নপত্র নেই।</p> : (
            <div className="scroll"><table className="tbl stack">
              <thead><tr><th>প্রশ্নপত্র</th><th>শ্রেণি · বিষয়</th><th>প্রশ্ন</th><th>অবস্থা</th>{role === 'admin' && <th>তৈরি করেছেন</th>}<th>বদল</th></tr></thead>
              <tbody>
                {papers.map(({ p, by, exam, n }) => (
                  <tr key={p.id}>
                    <td data-l="প্রশ্নপত্র"><Link href={`${base}/${p.id}`}><b>{p.title}</b></Link>{exam && exam !== p.title && <div className="sm mute">{exam}</div>}</td>
                    <td data-l="বিষয়">{subName.get(p.subjectId) ?? '—'}</td>
                    <td data-l="প্রশ্ন">{bn(n)}টি</td>
                    <td data-l="অবস্থা" className={p.status === 'final' ? 'ok' : p.status === 'submitted' ? 'bad' : 'mute'}>{STATUS_LABEL[p.status]}</td>
                    {role === 'admin' && <td data-l="তৈরি">{by ?? '—'}</td>}
                    <td data-l="বদল" className="sm">{bnDate(p.updatedAt.toISOString().slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <p className="sm mute">গোপনীয়তা: প্রশ্নপত্র দেখতে পারেন শুধু যিনি তৈরি করেছেন আর অ্যাডমিন। শিক্ষক "জমা দিন" চাপলে অ্যাডমিন দেখে "চূড়ান্ত" করেন; চূড়ান্ত হলে আর বদলানো যায় না।</p>
        </div>
      </main>
    </>
  );
}
