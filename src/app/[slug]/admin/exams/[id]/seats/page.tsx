import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections, students } from '@/db/schema';
import { examSeatplans } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/report-print.css';
import { activeClasses, getConfig } from '@/lib/config';
import { EXAM_PLAN_TABLES, missingTables } from '@/lib/db-ready';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { rollRanges, roomCapacity, seatPlan } from '@/lib/seatplan';
import { requireMember } from '@/lib/tenant';
import { CLOSED_YEAR_TEXT, isClosedYear } from '@/lib/years';
import { saveSeatPlan } from './actions';

export const metadata = { title: 'আসন বিন্যাস' };

const VIEWS = { grid: 'কক্ষের নকশা', door: 'দরজার তালিকা', sticker: 'বেঞ্চের স্টিকার' } as const;
type View = keyof typeof VIEWS;

export default async function SeatPlanPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ v?: string; ok?: string; e?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher', 'accountant']);
  const missing = await missingTables(EXAM_PLAN_TABLES);
  if (missing.length) return <SetupNeeded title="আসন বিন্যাস" file="neon-update-11.sql" missing={missing} />;
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const examsBase = `${instBase(slug)}/admin/exams`;
  if (await isClosedYear(inst.id, ex.yearId)) {
    return (<><PageHead title={`আসন বিন্যাস — ${ex.name}`} /><main className="page"><p className="alert">{CLOSED_YEAR_TEXT}</p></main></>);
  }
  const base = `${examsBase}/${ex.id}/seats`;
  const view: View = sp.v && sp.v in VIEWS ? (sp.v as View) : 'grid';
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type));
  const [plan] = await db.select().from(examSeatplans).where(eq(examSeatplans.examId, ex.id));
  const rooms = plan?.rooms ?? [];
  const chosen = cls.filter((c) => plan?.classIds.includes(c.id));

  const list = chosen.length ? await db.select({ id: students.id, name: students.name, roll: students.roll, code: students.code, classId: students.classId, sec: sections.name })
    .from(students).innerJoin(sections, eq(sections.id, students.sectionId))
    .where(and(inArray(students.classId, chosen.map((c) => c.id)), eq(students.status, 'active')))
    .orderBy(asc(sections.name), asc(students.roll)) : [];
  const groups = chosen.map((c) => list.filter((s) => s.classId === c.id));
  const { seats, left } = seatPlan(rooms, groups);
  const cName = new Map(cls.map((c) => [c.id, c.name]));
  const cap = roomCapacity(rooms);
  // শ্রেণির রঙ — নকশায় চোখে পড়ে
  const tones = ['#dbe7ff', '#ffe6c7', '#d8f3dc', '#f6d6e8', '#e7e0ff', '#fff3b0', '#d3f0f5'];
  const tone = new Map(chosen.map((c, i) => [c.id, tones[i % tones.length]]));
  const rollTxt = (rs: number[]) => rollRanges(rs).map(([a, b]) => (a === b ? bn(a) : `${bn(a)}–${bn(b)}`)).join(', ');

  return (
    <>
      <PageHead title={`আসন বিন্যাস — ${ex.name}`}>
        <Link className="btn" href={examsBase}>← পরীক্ষাসমূহ</Link>
        <Link className="btn" href={`${examsBase}/${ex.id}/schedule`}>পরীক্ষার রুটিন</Link>
        {seats.length > 0 && <PrintButton fileName={`seats-${ex.name}`} />}
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        {role === 'admin' && (
          <details className="card noprint" open={!plan}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>কক্ষ ও শ্রেণি {plan ? `(${bn(rooms.length)}টি কক্ষ, ${bn(cap)} আসন)` : ''}</summary>
            <form action={saveSeatPlan.bind(null, slug, ex.id)} style={{ marginTop: 10 }}>
              <label className="lb">কক্ষগুলো — প্রতি লাইনে: <b>কক্ষের নাম, বেঞ্চ সংখ্যা, প্রতি বেঞ্চে কতজন</b>
                <textarea name="rooms" rows={5} defaultValue={rooms.map((r) => `${r.name}, ${r.benches}, ${r.perBench}`).join('\n')} placeholder={'কক্ষ ১০১, 12, 2\nকক্ষ ১০২, 10, 3'} />
              </label>
              <p className="sm" style={{ margin: '10px 0 4px' }}>কোন শ্রেণিগুলো একসাথে বসবে (এক বেঞ্চে ভিন্ন শ্রেণি বসানো হয়)</p>
              <div className="row" style={{ flexWrap: 'wrap', gap: '4px 16px' }}>
                {cls.map((c) => <label key={c.id} className="sm"><input type="checkbox" name="cls" value={c.id} defaultChecked={plan ? plan.classIds.includes(c.id) : true} /> {c.name}</label>)}
              </div>
              <div style={{ marginTop: 10 }}><SubmitButton>সেভ ও বিন্যাস করুন</SubmitButton></div>
            </form>
          </details>
        )}

        {plan && (
          <>
            <div className="noprint row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {(Object.keys(VIEWS) as View[]).map((k) => <Link key={k} className={'btn s' + (view === k ? ' p' : '')} href={`${base}?v=${k}`}>{VIEWS[k]}</Link>)}
              <span className="sm mute" style={{ marginLeft: 'auto' }}>মোট {bn(list.length)} জন · আসন {bn(cap)}</span>
            </div>
            {left.length > 0 && <p className="alert bad">{bn(left.length)} জনের আসন হয়নি — কক্ষ বা বেঞ্চ বাড়ান।</p>}

            {view === 'grid' && rooms.map((r, ri) => {
              const rs = seats.filter((x) => x.room === ri);
              if (!rs.length) return null;
              return (
                <div key={ri} className="card" style={{ breakAfter: 'page' }}>
                  <div className="rp-head"><h1>{inst.name}</h1><p className="rp-title">{ex.name} — {r.name}</p></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                    {Array.from({ length: r.benches }, (_, b) => {
                      const on = rs.filter((x) => x.bench === b + 1);
                      if (!on.length) return null;
                      return (
                        <div key={b} style={{ border: '1px solid #999', borderRadius: 6, padding: 6 }}>
                          <div className="sm mute">বেঞ্চ {bn(b + 1)}</div>
                          <div style={{ display: 'flex', gap: 4 }}>{on.map((x) => (
                            <div key={x.s.id} style={{ flex: 1, background: tone.get(x.s.classId), borderRadius: 4, padding: '3px 4px', fontSize: 12, textAlign: 'center' }}>
                              {cName.get(x.s.classId)}<br /><b>রোল {bn(x.s.roll)}</b>
                            </div>
                          ))}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {view === 'door' && rooms.map((r, ri) => {
              const rs = seats.filter((x) => x.room === ri);
              if (!rs.length) return null;
              const keys = [...new Set(rs.map((x) => `${x.s.classId}|${x.s.sec}`))];
              return (
                <div key={ri} className="card" style={{ breakAfter: 'page' }}>
                  <div className="rp-head"><h1>{inst.name}</h1><p className="rp-title">{ex.name}</p></div>
                  <h2 style={{ fontSize: 34, textAlign: 'center', margin: '8px 0 14px' }}>{r.name}</h2>
                  <table className="rp-tbl" style={{ fontSize: 16 }}>
                    <thead><tr><th>শ্রেণি</th><th>শাখা</th><th>রোল</th><th>জন</th></tr></thead>
                    <tbody>{keys.map((k) => {
                      const [cid, sec] = k.split('|');
                      const rolls = rs.filter((x) => x.s.classId === cid && x.s.sec === sec).map((x) => x.s.roll);
                      return <tr key={k}><td>{cName.get(cid)}</td><td>{sec}</td><td><b>{rollTxt(rolls)}</b></td><td>{bn(rolls.length)}</td></tr>;
                    })}</tbody>
                  </table>
                  <p style={{ textAlign: 'right', marginTop: 8 }}>মোট: <b>{bn(rs.length)}</b> জন</p>
                </div>
              );
            })}

            {view === 'sticker' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {seats.map((x) => (
                  <div key={x.s.id} style={{ border: '1px dashed #666', padding: '6px 8px', fontSize: 12, breakInside: 'avoid', background: '#fff' }}>
                    <b style={{ fontSize: 13 }}>{x.s.name}</b><br />
                    {cName.get(x.s.classId)} · {x.s.sec} · রোল <b>{bn(x.s.roll)}</b><br />
                    <span className="mute">{rooms[x.room].name} · বেঞ্চ {bn(x.bench)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {!plan && role !== 'admin' && <p className="empty">এখনো আসন বিন্যাস করা হয়নি।</p>}
      </main>
    </>
  );
}
