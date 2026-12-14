import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, memberships, sections, students, teacherAssignments, users } from '@/db/schema';
import { resultRecords, resultSettings, type SubjectDetail } from '@/db/schema-results';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { ResultNav } from '@/components/ResultNav';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getSettings, gpaText, loadSubjects } from '@/lib/result-center';
import { sortScale } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { rollSql } from '@/lib/years';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'বিশ্লেষণ — ফলাফল কেন্দ্র' };

const pct = (a: number, b: number) => (b ? Math.round((a * 100) / b) : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function Bar({ value, max, bad }: { value: number; max: number; bad?: boolean }) {
  return <div className="progress" style={{ height: 10, minWidth: 80 }}><i style={{ width: `${max ? (value / max) * 100 : 0}%`, background: bad ? 'var(--bad)' : undefined }} /></div>;
}

export default async function Analytics({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const settings = await getSettings(inst.id, ex.id);
  if (!settings) notFound();
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const present = new Set((await db.selectDistinct({ c: resultRecords.classId }).from(resultRecords).where(eq(resultRecords.examId, ex.id))).map((x) => x.c));
  const c = cls.find((x) => x.id === sp.c) ?? cls.find((x) => present.has(x.id)) ?? cls[0];
  if (!c) notFound();
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;

  const R = await rollSql(inst.id, ex.yearId); // বন্ধ বছরে সেই বছরের রোল
  const [subs, secs, rows] = await Promise.all([
    loadSubjects(inst.id, ex.id, c.id),
    db.query.sections.findMany({ where: eq(sections.classId, c.id), orderBy: asc(sections.name) }),
    db.select({ r: resultRecords, name: students.name, roll: R })
      .from(resultRecords).innerJoin(students, eq(students.id, resultRecords.studentId))
      .where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.classId, c.id))),
  ]);
  const secName = new Map(secs.map((s) => [s.id, s.name]));
  const done = rows.filter((x) => x.r.status !== 'incomplete');
  const passed = done.filter((x) => x.r.status === 'passed');
  const scale = sortScale(settings.scale);
  const top = scale[0];
  const letters = scale.map((g) => [g.letter, done.filter((x) => x.r.letter === g.letter).length] as const);
  const lm = Math.max(1, ...letters.map((l) => l[1]));

  // বিষয়ভিত্তিক
  const subjectStats = subs.map((s) => {
    const ds = rows.map((x) => x.r.detail.find((d) => d.subjectId === s.subjectId)).filter((d) => d && d.total != null) as SubjectDetail[];
    const sat = ds.filter((d) => !d.absent);
    const ps = sat.map((d) => (d.total! / d.full) * 100);
    return {
      s, n: ds.length, absent: ds.length - sat.length, avg: avg(ps), hi: ps.length ? Math.max(...ps) : null, lo: ps.length ? Math.min(...ps) : null,
      pass: ds.filter((d) => d.passed).length, topN: ds.filter((d) => d.letter === top.letter).length, grace: ds.filter((d) => d.grace > 0).length,
    };
  });

  // শাখাভিত্তিক
  const sectionStats = secs.map((sec) => {
    const rs = done.filter((x) => x.r.sectionId === sec.id);
    return { sec, n: rs.length, pass: rs.filter((x) => x.r.status === 'passed').length, gpa: avg(rs.filter((x) => x.r.status === 'passed').map((x) => x.r.gpa ?? 0)) };
  });

  // শিক্ষকভিত্তিক (বরাদ্দ করা শাখা-বিষয়)
  const assigns = secs.length ? await db.select({ sectionId: teacherAssignments.sectionId, subjectId: teacherAssignments.subjectId, name: users.name })
    .from(teacherAssignments).innerJoin(memberships, eq(memberships.id, teacherAssignments.membershipId)).innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(teacherAssignments.institutionId, inst.id), inArray(teacherAssignments.sectionId, secs.map((s) => s.id)))) : [];
  const teacherMap = new Map<string, { name: string; ps: number[]; pass: number; n: number; pairs: string[] }>();
  for (const a of assigns) {
    if (!a.subjectId) continue;
    const sub = subs.find((s) => s.subjectId === a.subjectId);
    if (!sub) continue;
    const t = teacherMap.get(a.name) ?? { name: a.name, ps: [], pass: 0, n: 0, pairs: [] };
    t.pairs.push(`${sub.name} (${secName.get(a.sectionId)})`);
    for (const x of rows) {
      if (x.r.sectionId !== a.sectionId) continue;
      const d = x.r.detail.find((y) => y.subjectId === a.subjectId);
      if (!d || d.total == null) continue;
      t.n++; if (d.passed) t.pass++; if (!d.absent) t.ps.push((d.total / d.full) * 100);
    }
    teacherMap.set(a.name, t);
  }
  const teachers = [...teacherMap.values()].filter((t) => t.n).sort((a, b) => (avg(b.ps) ?? 0) - (avg(a.ps) ?? 0));

  // ঝুঁকিতে থাকা শিক্ষার্থী: ফেল, অথবা আগের পরীক্ষার চেয়ে GPA ০.৭৫+ কমেছে
  const prevExam = (await db.select({ id: exams.id, name: exams.name }).from(exams)
    .innerJoin(resultSettings, eq(resultSettings.examId, exams.id))
    .where(and(eq(exams.institutionId, inst.id), eq(exams.yearId, ex.yearId), lt(exams.createdAt, ex.createdAt)))
    .orderBy(desc(exams.createdAt)).limit(1))[0];
  const prev = prevExam && rows.length
    ? new Map((await db.select({ s: resultRecords.studentId, gpa: resultRecords.gpa, status: resultRecords.status }).from(resultRecords)
      .where(and(eq(resultRecords.examId, prevExam.id), inArray(resultRecords.studentId, rows.map((x) => x.r.studentId))))).map((p) => [p.s, p]))
    : new Map<string, { gpa: number | null; status: string }>();
  const risk = rows.map((x) => {
    const p = prev.get(x.r.studentId);
    const drop = p && p.status !== 'incomplete' && x.r.status !== 'incomplete' && p.gpa != null && x.r.gpa != null ? p.gpa - x.r.gpa : 0;
    return { ...x, drop, prevGpa: p?.gpa ?? null };
  }).filter((x) => x.r.status === 'failed' || x.drop >= 0.75)
    .sort((a, b) => b.r.failedCount - a.r.failedCount || b.drop - a.drop);
  const toppers = [...passed].sort((a, b) => (a.r.meritClass ?? 1e9) - (b.r.meritClass ?? 1e9)).slice(0, 10);

  return (
    <>
      <PageHead title={`বিশ্লেষণ — ${ex.name}`} sub={c.name}><PrintButton /></PageHead>
      <main className="page">
        <ResultNav base={base} active="/analytics" admin={role === 'admin'} />
        <form className="card row noprint" action={`${base}/analytics`}>
          <label className="lb">শ্রেণি<AutoSubmitSelect name="c" defaultValue={c.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}{present.has(x.id) ? '' : ' (ফল নেই)'}</option>)}</AutoSubmitSelect></label>
          <button className="btn">দেখুন</button>
        </form>

        <div className="tiles">
          <div className="tile hi"><span>পাসের হার</span><b>{bn(pct(passed.length, done.length))}%</b><span>{bn(passed.length)} / {bn(done.length)} জন</span></div>
          <div className="tile"><span>গড় GPA (উত্তীর্ণদের)</span><b>{gpaText(avg(passed.map((x) => x.r.gpa ?? 0)))}</b></div>
          <div className="tile"><span>{top.letter} পেয়েছে</span><b>{bn(letters[0][1])} জন</b></div>
          <div className="tile"><span>অকৃতকার্য</span><b className="bad">{bn(done.length - passed.length)} জন</b></div>
          {rows.length > done.length && <div className="tile"><span>নম্বর অসম্পূর্ণ</span><b className="warn">{bn(rows.length - done.length)} জন</b></div>}
        </div>

        <div className="g2">
          <div className="card">
            <h2>গ্রেড বণ্টন</h2>
            {letters.map(([g, n]) => (
              <div key={g} style={{ display: 'grid', gridTemplateColumns: '6em minmax(0,1fr) 2.5em', gap: 10, alignItems: 'center', marginBottom: 6 }}>
                <span>{g}</span><Bar value={n} max={lm} bad={g === scale.at(-1)!.letter} /><b className="r">{bn(n)}</b>
              </div>
            ))}
          </div>
          <div className="card">
            <h2>শাখাভিত্তিক তুলনা</h2>
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>শাখা</th><th className="r">পরীক্ষার্থী</th><th>পাসের হার</th><th className="r">গড় GPA</th></tr></thead>
              <tbody>
                {sectionStats.map((x) => (
                  <tr key={x.sec.id}>
                    <td>{x.sec.name}</td><td className="r">{bn(x.n)}</td>
                    <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Bar value={x.pass} max={x.n} /> {bn(pct(x.pass, x.n))}%</div></td>
                    <td className="r">{gpaText(x.gpa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card scroll">
          <h2>বিষয়ভিত্তিক ফল</h2>
          <table style={{ fontSize: 14 }}>
            <thead><tr><th>বিষয়</th><th className="r">পরীক্ষার্থী</th><th className="r">অনুপস্থিত</th><th>পাসের হার</th><th className="r">গড়</th><th className="r">সর্বোচ্চ</th><th className="r">সর্বনিম্ন</th><th className="r">{top.letter}</th><th className="r">গ্রেস</th></tr></thead>
            <tbody>
              {subjectStats.map((x) => (
                <tr key={x.s.subjectId}>
                  <td><b>{x.s.name}</b></td><td className="r">{bn(x.n)}</td><td className="r">{bn(x.absent)}</td>
                  <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Bar value={x.pass} max={x.n} bad={pct(x.pass, x.n) < 60} /> {bn(pct(x.pass, x.n))}%</div></td>
                  <td className="r">{x.avg == null ? '—' : `${bn(Math.round(x.avg))}%`}</td>
                  <td className="r">{x.hi == null ? '—' : `${bn(Math.round(x.hi))}%`}</td>
                  <td className="r">{x.lo == null ? '—' : `${bn(Math.round(x.lo))}%`}</td>
                  <td className="r">{bn(x.topN)}</td><td className="r">{bn(x.grace)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="sm mute">শতাংশ = প্রাপ্ত ÷ পূর্ণমান। পাসের হার ৬০%-এর নিচে লাল।</p>
        </div>

        {teachers.length > 0 && (
          <div className="card scroll">
            <h2>শিক্ষকভিত্তিক ফল</h2>
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>শিক্ষক</th><th>বিষয় (শাখা)</th><th className="r">পরীক্ষার্থী</th><th>পাসের হার</th><th className="r">গড় নম্বর</th></tr></thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.name}>
                    <td><b>{t.name}</b></td><td className="sm">{t.pairs.join(', ')}</td><td className="r">{bn(t.n)}</td>
                    <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Bar value={t.pass} max={t.n} /> {bn(pct(t.pass, t.n))}%</div></td>
                    <td className="r">{avg(t.ps) == null ? '—' : `${bn(Math.round(avg(t.ps)!))}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sm mute">একাডেমিক সেটআপে যে শিক্ষককে যে শাখা-বিষয় বরাদ্দ করা আছে, সেই অনুযায়ী। শুধু সংখ্যা দেখে মূল্যায়ন নয় — শাখার আগের অবস্থাও বিবেচনা করুন।</p>
          </div>
        )}

        <div className="g2">
          <div className="card scroll">
            <h2>মেধাতালিকা — শীর্ষ ১০</h2>
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>মেধা</th><th>নাম</th><th>শাখা · রোল</th><th className="r">GPA</th><th className="r">মোট</th></tr></thead>
              <tbody>
                {toppers.map((x) => (
                  <tr key={x.r.studentId}><td>{bn(x.r.meritClass ?? '')}</td><td><b>{x.name}</b></td><td>{secName.get(x.r.sectionId)} · {bn(x.roll)}</td><td className="r">{gpaText(x.r.gpa)}</td><td className="r">{bn(x.r.total)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card scroll">
            <h2>বিশেষ নজর দরকার ({bn(risk.length)} জন)</h2>
            {risk.length ? (
              <table style={{ fontSize: 14 }}>
                <thead><tr><th>নাম</th><th>শাখা · রোল</th><th>কারণ</th></tr></thead>
                <tbody>
                  {risk.slice(0, 40).map((x) => (
                    <tr key={x.r.studentId}>
                      <td><Link href={`${base}/marksheets?c=${c.id}&st=${x.r.studentId}`}><b>{x.name}</b></Link></td>
                      <td>{secName.get(x.r.sectionId)} · {bn(x.roll)}</td>
                      <td className="sm">
                        {x.r.status === 'failed' && <span className="bad">{bn(x.r.failedCount)} বিষয়ে ফেল: {x.r.detail.filter((d) => d.passed === false && d.kind === 'compulsory' && !d.isFourth).map((d) => d.name).join(', ')}</span>}
                        {x.drop >= 0.75 && <> {x.r.status === 'failed' ? '· ' : ''}GPA {gpaText(x.prevGpa)} → {gpaText(x.r.gpa)} ({prevExam?.name})</>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="empty">কেউ নেই।</p>}
            <p className="sm mute">অকৃতকার্য, অথবা আগের পরীক্ষার চেয়ে GPA ০.৭৫ বা তার বেশি কমেছে{prevExam ? ` (তুলনা: ${prevExam.name})` : ' (আগের কোনো পরীক্ষা ফলাফল কেন্দ্রে নেই)'}।</p>
          </div>
        </div>
      </main>
    </>
  );
}
