import { and, asc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, invoices, sections, students, subjects } from '@/db/schema';
import { examSchedule } from '@/db/schema-extra';
import { orEmpty } from '@/lib/db-ready';
import { bnTime } from '@/lib/routine';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { activeClasses, getConfig } from '@/lib/config';
import { CLOSED_YEAR_TEXT, isClosedYear } from '@/lib/years';

export const metadata = { title: 'অ্যাডমিট কার্ড' };

export default async function AdmitCards({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ c?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'teacher', 'accountant']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  // উন্নীতকরণের পর আগের বছরের পরীক্ষা — এখনকার শিক্ষার্থী দেখালে ভুল হতো
  if (await isClosedYear(inst.id, ex.yearId)) {
    return (<><PageHead title={`অ্যাডমিট কার্ড — ${ex.name}`} /><main className="page"><p className="alert">{CLOSED_YEAR_TEXT}</p></main></>);
  }
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const due = sql<number>`coalesce((select sum(${invoices.amount} - ${invoices.paid}) from ${invoices} where ${invoices.studentId} = ${students.id}), 0)`.mapWith(Number);
  const list = c ? await db.select({ s: students, sec: sections.name, due }).from(students)
    .innerJoin(sections, eq(sections.id, students.sectionId))
    .where(and(eq(students.classId, c.id), eq(students.status, 'active')))
    .orderBy(asc(sections.name), asc(students.roll)) : [];
  // পরীক্ষার রুটিন বসানো থাকলে কার্ডের নিচে ছোট করে
  const sched = c ? await orEmpty(db.select({ d: examSchedule.examDate, t: examSchedule.startTime, sub: subjects.name }).from(examSchedule)
    .innerJoin(subjects, eq(subjects.id, examSchedule.subjectId))
    .where(and(eq(examSchedule.examId, ex.id), eq(examSchedule.classId, c.id))).orderBy(asc(examSchedule.examDate), asc(examSchedule.startTime))) : [];

  return (
    <>
      <PageHead title={`অ্যাডমিট কার্ড — ${ex.name}`} sub={c?.name}>
        <Link className="btn" href={`${instBase(slug)}/admin/exams`}>← পরীক্ষাসমূহ</Link><PrintButton />
      </PageHead>
      <main className="page">
        <form className="card row noprint" action={`${instBase(slug)}/admin/exams/${ex.id}/admit`}>
          <label className="lb">শ্রেণি<select name="c" defaultValue={c?.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <button className="btn">দেখুন</button>
        </form>
        <p className="sm mute noprint" style={{ margin: 0 }}>বকেয়া থাকলে কার্ডে "বকেয়া পরিশোধ সাপেক্ষে" লেখা থাকবে। প্রিন্টে প্রতি পাতায় কয়েকটা কার্ড আসবে — কেটে আলাদা করবেন।</p>
        <div className="g2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))', gap: 12 }}>
          {list.map(({ s, sec, due: d }) => (
            <div key={s.id} className="paper" style={{ padding: 14, breakInside: 'avoid' }}>
              <div className="ph" style={{ paddingBottom: 6, marginBottom: 8 }}>
                <b style={{ fontSize: 17 }}>{inst.name}</b>
                <span style={{ fontSize: 13 }}>{ex.name} · প্রবেশপত্র{ex.startDate ? ` · শুরু ${bnDate(ex.startDate)}` : ''}</span>
              </div>
              <div style={{ fontSize: 14 }}>
                <b style={{ fontSize: 16 }}>{s.name}</b><br />
                {c?.name} · শাখা {sec} · রোল <b>{bn(s.roll)}</b> · আইডি {bn(s.code)}
                {d > 0 && <><br /><span style={{ color: '#c8322f' }}>বকেয়া পরিশোধ সাপেক্ষে</span></>}
              </div>
              {sched.length > 0 && (
                <table style={{ width: '100%', marginTop: 8, fontSize: 11, borderCollapse: 'collapse' }}>
                  <tbody>{sched.map((x, i) => (
                    <tr key={i} style={{ borderTop: '1px solid #ddd' }}><td>{bnDate(x.d)}</td><td>{x.sub}</td><td style={{ textAlign: 'right' }}>{x.t ? bnTime(x.t) : ''}</td></tr>
                  ))}</tbody>
                </table>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: sched.length ? 18 : 26, fontSize: 12 }}>
                <span style={{ borderTop: '1px solid #111' }}>শ্রেণি শিক্ষক</span>
                <span style={{ borderTop: '1px solid #111' }}>{term(inst.type, inst.site).head}</span>
              </div>
            </div>
          ))}
        </div>
        {!list.length && <p className="empty">এই শ্রেণিতে কোনো শিক্ষার্থী নেই।</p>}
      </main>
    </>
  );
}
