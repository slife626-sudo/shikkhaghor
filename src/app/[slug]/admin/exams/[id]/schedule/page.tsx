import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, subjects } from '@/db/schema';
import { examSchedule } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/report-print.css';
import { activeClasses, DAY_NAMES, getConfig } from '@/lib/config';
import { EXAM_PLAN_TABLES, missingTables } from '@/lib/db-ready';
import { bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { bnTime } from '@/lib/routine';
import { requireMember } from '@/lib/tenant';
import { isClosedYear } from '@/lib/years';
import { saveSchedule } from './actions';

export const metadata = { title: 'পরীক্ষার রুটিন' };

const timeText = (s: string | null, e: string | null) => (s ? `${bnTime(s)}${e ? `–${bnTime(e)}` : ''}` : '');

export default async function ExamScheduleTable({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ c?: string; ok?: string; e?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher', 'accountant']);
  const missing = await missingTables(EXAM_PLAN_TABLES);
  if (missing.length) return <SetupNeeded title="পরীক্ষার রুটিন" file="neon-update-11.sql" missing={missing} />;
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const closed = await isClosedYear(inst.id, ex.yearId);
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type));
  const base = `${instBase(slug)}/admin/exams/${ex.id}/schedule`;
  const c = cls.find((x) => x.id === sp.c);
  const canEdit = role === 'admin' && !closed;

  const [rows, subs] = await Promise.all([
    db.select({ r: examSchedule, sub: subjects.name }).from(examSchedule).innerJoin(subjects, eq(subjects.id, examSchedule.subjectId))
      .where(eq(examSchedule.examId, ex.id)).orderBy(asc(examSchedule.examDate), asc(examSchedule.startTime)),
    c ? db.select({ id: subjects.id, name: subjects.name }).from(subjects).where(eq(subjects.classId, c.id)).orderBy(asc(subjects.sortOrder), asc(subjects.name)) : Promise.resolve([]),
  ]);
  const mine = new Map(rows.filter((x) => x.r.classId === c?.id).map((x) => [x.r.subjectId, x.r]));
  // সবার রুটিন: তারিখ × শ্রেণি
  const dates = [...new Set(rows.map((x) => x.r.examDate))].sort();
  const usedCls = cls.filter((k) => rows.some((x) => x.r.classId === k.id));
  const at = new Map<string, typeof rows>();
  rows.forEach((x) => at.set(`${x.r.examDate}|${x.r.classId}`, [...(at.get(`${x.r.examDate}|${x.r.classId}`) ?? []), x]));
  const dayOf = (d: string) => DAY_NAMES[new Date(`${d}T00:00:00Z`).getUTCDay()];
  const anyTime = rows.find((x) => x.r.startTime)?.r;

  return (
    <>
      <PageHead title={`পরীক্ষার রুটিন — ${ex.name}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/exams`}>← পরীক্ষাসমূহ</Link>
        <Link className="btn" href={`${instBase(slug)}/admin/exams/${ex.id}/seats`}>আসন বিন্যাস</Link>
        {!c && <PrintButton fileName={`exam-routine-${ex.name}`} />}
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {canEdit && (
          <form className="card noprint row" action={base}>
            <label className="lb">শ্রেণির রুটিন বসান<select name="c" defaultValue={c?.id ?? ''}><option value="">— সব শ্রেণির রুটিন দেখুন</option>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <button className="btn">খুলুন</button>
          </form>
        )}

        {c && canEdit ? (
          <form className="card" action={saveSchedule.bind(null, slug, ex.id, c.id)}>
            <h2>{c.name}</h2>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
              <label className="lb">সাধারণ শুরু<input type="time" name="defStart" defaultValue={anyTime?.startTime ?? '10:00'} /></label>
              <label className="lb">সাধারণ শেষ<input type="time" name="defEnd" defaultValue={anyTime?.endTime ?? '13:00'} /></label>
              <span className="sm mute" style={{ alignSelf: 'end' }}>কোনো বিষয়ের সময় আলাদা হলে সেই সারিতে দিন; খালি রাখলে সাধারণ সময় বসবে।</span>
            </div>
            <div className="scroll"><table className="tbl">
              <thead><tr><th>বিষয়</th><th>তারিখ</th><th>শুরু</th><th>শেষ</th></tr></thead>
              <tbody>{subs.map((s) => {
                const r = mine.get(s.id);
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td><input type="date" name={`d_${s.id}`} defaultValue={r?.examDate ?? ''} /></td>
                    <td><input type="time" name={`s_${s.id}`} defaultValue={r?.startTime ?? ''} /></td>
                    <td><input type="time" name={`e_${s.id}`} defaultValue={r?.endTime ?? ''} /></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            {!subs.length && <p className="empty">এই শ্রেণিতে বিষয় নেই।</p>}
            <div className="row" style={{ marginTop: 10 }}><SubmitButton>সেভ করুন</SubmitButton><Link className="btn" href={base}>সব শ্রেণির রুটিন</Link><span className="sm mute">তারিখ খালি = সেই বিষয়ের পরীক্ষা এবার নেই।</span></div>
          </form>
        ) : (
          <div className="card">
            <div className="rp-head"><h1>{inst.name}</h1><p className="rp-title">{ex.name} — পরীক্ষার রুটিন</p></div>
            {dates.length ? (
              <div className="scroll"><table className="rp-tbl">
                <thead><tr><th>তারিখ</th>{usedCls.map((k) => <th key={k.id}>{k.name}</th>)}</tr></thead>
                <tbody>{dates.map((d) => (
                  <tr key={d}>
                    <td><b>{bnDate(d)}</b><div className="sm mute">{dayOf(d)}</div></td>
                    {usedCls.map((k) => (
                      <td key={k.id}>{(at.get(`${d}|${k.id}`) ?? []).map((x) => (
                        <div key={x.r.id}>{x.sub}<div className="sm mute">{timeText(x.r.startTime, x.r.endTime)}</div></div>
                      ))}</td>
                    ))}
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty">এখনো রুটিন বসানো হয়নি{canEdit ? ' — উপরে শ্রেণি বাছাই করুন।' : '।'}</p>}
          </div>
        )}
      </main>
    </>
  );
}
