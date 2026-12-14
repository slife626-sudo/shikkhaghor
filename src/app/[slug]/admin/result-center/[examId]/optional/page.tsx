import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections, students } from '@/db/schema';
import { resultOptionalChoices } from '@/db/schema-results';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { PageHead } from '@/components/PageHead';
import { ResultNav } from '@/components/ResultNav';
import { SubmitButton } from '@/components/SubmitButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getSettings, loadSubjects } from '@/lib/result-center';
import { requireMember } from '@/lib/tenant';
import { saveChoices } from '../../actions';
import { activeClasses, getConfig } from '@/lib/config';
import { CLOSED_YEAR_TEXT, isClosedYear } from '@/lib/years';

export const metadata = { title: '৪র্থ বিষয় — ফলাফল কেন্দ্র' };

export default async function OptionalPage({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string; ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex || !(await getSettings(inst.id, ex.id))) notFound();
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  // উন্নীতকরণের পর আগের বছরের পরীক্ষা — এখনকার শিক্ষার্থী দেখালে ভুল হতো
  if (await isClosedYear(inst.id, ex.yearId)) {
    return (<><PageHead title={`৪র্থ বিষয় — ${ex.name}`} /><main className="page"><ResultNav base={base} active="/optional" admin /><p className="alert">{CLOSED_YEAR_TEXT}</p></main></>);
  }
  const opts = c ? (await loadSubjects(inst.id, ex.id, c.id)).filter((s) => s.kind === 'optional') : [];
  const list = c ? await db.select({ s: students, sec: sections.name }).from(students).innerJoin(sections, eq(sections.id, students.sectionId))
    .where(and(eq(students.institutionId, inst.id), eq(students.classId, c.id), eq(students.status, 'active')))
    .orderBy(asc(sections.name), asc(students.roll)) : [];
  const ch = list.length ? await db.select().from(resultOptionalChoices).where(inArray(resultOptionalChoices.studentId, list.map((x) => x.s.id))) : [];
  const cm = new Map(ch.map((x) => [x.studentId, x.subjectId]));

  return (
    <>
      <PageHead title={`৪র্থ বিষয় — ${ex.name}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/result-center`}>← সব পরীক্ষা</Link>
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="/optional" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <form className="card row" action={`${base}/optional`}>
          <label className="lb">শ্রেণি<AutoSubmitSelect name="c" defaultValue={c?.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</AutoSubmitSelect></label>
          <button className="btn">দেখুন</button>
        </form>
        {!opts.length ? (
          <p className="alert">এই শ্রেণিতে কোনো বিষয় "ঐচ্ছিক (৪র্থ)" ধরনের নয়। আগে <Link href={`${base}/settings?c=${c?.id ?? ''}`}>নিয়ম ও বিষয়</Link> পাতায় বিষয়ের ধরন ঠিক করুন।</p>
        ) : (
          <form className="card" action={saveChoices.bind(null, slug, ex.id, c!.id)}>
            <p className="sm mute">
              {opts.length === 1
                ? `ঐচ্ছিক বিষয় একটাই (${opts[0].name}) — কিছু না বাছলে সবার ৪র্থ বিষয় এটাই ধরা হবে।`
                : 'ঐচ্ছিক বিষয় একাধিক — প্রত্যেকের ৪র্থ বিষয় বেছে দিন। না বাছলে কোনো ৪র্থ বিষয় ধরা হবে না।'}
              {' '}৪র্থ বিষয় শিক্ষার্থীর নিজস্ব, তাই অনুমোদনের আগের সব পরীক্ষায় প্রযোজ্য।
            </p>
            <div className="scroll">
              <table>
                <thead><tr><th>শাখা</th><th>রোল</th><th>নাম</th><th>৪র্থ বিষয়</th></tr></thead>
                <tbody>
                  {list.map(({ s, sec }) => (
                    <tr key={s.id}>
                      <td>{sec}</td><td>{bn(s.roll)}</td><td>{s.name}</td>
                      <td>
                        <select name={`o_${s.id}`} defaultValue={cm.get(s.id) ?? ''} aria-label={`${s.name}-এর ৪র্থ বিষয়`}>
                          <option value="">{opts.length === 1 ? `— (${opts[0].name})` : '— নেই'}</option>
                          {opts.map((o) => <option key={o.subjectId} value={o.subjectId}>{o.name}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="actions"><SubmitButton>সেভ করুন</SubmitButton></div>
          </form>
        )}
      </main>
    </>
  );
}
