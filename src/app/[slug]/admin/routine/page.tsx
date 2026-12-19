import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, memberships, sections, subjects, users } from '@/db/schema';
import { classRoutine } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/report-print.css';
import { DAY_NAMES, getConfig } from '@/lib/config';
import { missingTables, ROUTINE_TABLES } from '@/lib/db-ready';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { bnTime, slotKey, teacherClashes } from '@/lib/routine';
import { requireMember } from '@/lib/tenant';
import { saveRoutine, saveRoutineSetup } from './actions';

export const metadata = { title: 'ক্লাস রুটিন' };

export default async function Routine({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; t?: string; edit?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, session } = await requireMember(slug, ['admin', 'teacher']);
  const missing = await missingTables(ROUTINE_TABLES);
  if (missing.length) return <SetupNeeded title="ক্লাস রুটিন" file="neon-update-11.sql" missing={missing} />;
  const cfg = getConfig(inst.site, inst.type);
  const { days, periods } = cfg.routine;
  const admin = role === 'admin';
  const base = `${instBase(slug)}/admin/routine`;

  const [secs, teachers] = await Promise.all([
    db.select({ id: sections.id, name: sections.name, classId: classes.id, cls: classes.name }).from(sections)
      .innerJoin(classes, eq(classes.id, sections.classId)).where(eq(sections.institutionId, inst.id)).orderBy(asc(classes.sortOrder), asc(sections.name)),
    db.select({ id: memberships.id, name: users.name, userId: users.id, role: memberships.role }).from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.institutionId, inst.id), inArray(memberships.role, ['teacher', 'admin']))).orderBy(asc(users.name)),
  ]);
  const off = new Set(cfg.inactiveClasses);
  const activeSecs = secs.filter((x) => !off.has(x.classId));
  const me = teachers.find((t) => t.userId === session.uid);
  // শিক্ষক: নিজের রুটিন; অ্যাডমিন: শাখা বা শিক্ষক বাছাই
  const teacherId = !admin ? me?.id : teachers.find((t) => t.id === sp.t)?.id;
  const sec = teacherId ? undefined : activeSecs.find((x) => x.id === sp.s) ?? activeSecs[0];
  const editing = admin && Boolean(sp.edit) && Boolean(sec);

  const slots = teacherId
    ? await db.select().from(classRoutine).where(and(eq(classRoutine.institutionId, inst.id), eq(classRoutine.teacherId, teacherId)))
    : sec ? await db.select().from(classRoutine).where(eq(classRoutine.sectionId, sec.id)) : [];
  const subIds = [...new Set(slots.map((x) => x.subjectId).filter((x): x is string => Boolean(x)))];
  const [classSubs, usedSubs] = await Promise.all([
    sec ? db.select({ id: subjects.id, name: subjects.name }).from(subjects).where(eq(subjects.classId, sec.classId)).orderBy(asc(subjects.sortOrder), asc(subjects.name)) : Promise.resolve([]),
    subIds.length ? db.select({ id: subjects.id, name: subjects.name }).from(subjects).where(inArray(subjects.id, subIds)) : Promise.resolve([]),
  ]);
  const subName = new Map([...classSubs, ...usedSubs].map((x) => [x.id, x.name]));
  const tName = new Map(teachers.map((t) => [t.id, t.name]));
  const secName = new Map(secs.map((x) => [x.id, `${x.cls} · ${x.name}`]));
  const cell = new Map(slots.map((x) => [slotKey(x.day, x.period), x]));
  // শিক্ষক-রুটিনে একই সময়ে একাধিক শাখা থাকতে পারে
  const tCells = new Map<string, typeof slots>();
  if (teacherId) slots.forEach((x) => tCells.set(slotKey(x.day, x.period), [...(tCells.get(slotKey(x.day, x.period)) ?? []), x]));
  const clashes = sec && admin ? (() => {
    const ids = [...new Set(slots.map((x) => x.teacherId).filter(Boolean))] as string[];
    return ids;
  })() : [];
  const others = clashes.length ? await db.select().from(classRoutine).where(and(eq(classRoutine.institutionId, inst.id), inArray(classRoutine.teacherId, clashes))) : [];
  const clashList = sec ? teacherClashes(slots, others.filter((o) => o.sectionId !== sec.id)) : [];
  const title = teacherId ? `${tName.get(teacherId) ?? ''}-এর রুটিন` : sec ? `${sec.cls} · ${sec.name}` : '';
  const here = teacherId ? `${base}?t=${teacherId}` : sec ? `${base}?s=${sec.id}` : base;
  const okMsg = sp.ok === 'saved' ? 'রুটিন সেভ হয়েছে।' : sp.ok?.startsWith('saved-clash-') ? `রুটিন সেভ হয়েছে — তবে ${bn(Number(sp.ok.slice(12)))}টি ঘরে একই শিক্ষক একই সময়ে অন্য শাখায়ও আছেন (নিচে দেখুন)।` : sp.ok === 'setup' ? 'বার ও পিরিয়ড সেভ হয়েছে।' : '';

  return (
    <>
      <PageHead title="ক্লাস রুটিন" sub={title}>
        {admin && sec && !editing && <Link className="btn p" href={`${here}&edit=1`}>সম্পাদনা</Link>}
        {editing && <Link className="btn" href={here}>দেখার মোড</Link>}
        {!editing && <PrintButton fileName={`routine-${title}`} />}
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {okMsg && <p className={'alert ' + (sp.ok?.startsWith('saved-clash') ? 'bad' : 'ok')}>{okMsg}</p>}
        {!admin && !me && <p className="alert">আপনার শিক্ষক-প্রোফাইল পাওয়া যায়নি।</p>}

        {admin && (
          <form className="card noprint fg" action={base}>
            <label>শাখা<select name="s" defaultValue={sec?.id ?? ''}><option value="">—</option>{activeSecs.map((x) => <option key={x.id} value={x.id}>{x.cls} · {x.name}</option>)}</select></label>
            <label>অথবা শিক্ষকের রুটিন<select name="t" defaultValue={teacherId ?? ''}><option value="">—</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            <div style={{ alignSelf: 'end' }}><button className="btn">দেখুন</button></div>
          </form>
        )}

        <div className="card">
          <div className="rp-head"><h1>{inst.name}</h1><p className="rp-title">ক্লাস রুটিন — {title}</p></div>
          {editing ? (
            <form action={saveRoutine.bind(null, slug, sec!.id)}>
              <div className="scroll"><table className="rp-tbl">
                <thead><tr><th>বার</th>{periods.map((p, i) => <th key={i}>{p.label}<div className="sm mute">{bnTime(p.start)}{p.end ? `–${bnTime(p.end)}` : ''}</div></th>)}</tr></thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d}>
                      <td><b>{DAY_NAMES[d]}</b></td>
                      {periods.map((_, i) => {
                        const x = cell.get(slotKey(d, i + 1));
                        return (
                          <td key={i} style={{ minWidth: 130 }}>
                            <select name={`s_${d}_${i + 1}`} defaultValue={x?.subjectId ?? ''} style={{ width: '100%', marginBottom: 4 }} aria-label="বিষয়">
                              <option value="">— বিষয়</option>{classSubs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                            <select name={`t_${d}_${i + 1}`} defaultValue={x?.teacherId ?? ''} style={{ width: '100%' }} aria-label="শিক্ষক">
                              <option value="">— শিক্ষক</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <div className="row" style={{ marginTop: 10 }}><SubmitButton>সেভ করুন</SubmitButton><span className="sm mute">খালি ঘর = সেই পিরিয়ডে ক্লাস নেই। একই শিক্ষক একই সময়ে অন্য শাখায় থাকলে সেভের পর সতর্ক করবে।</span></div>
            </form>
          ) : !teacherId && !sec ? <p className="empty">একাডেমিক সেটআপে আগে শাখা যোগ করুন।</p> : (
            <div className="scroll"><table className="rp-tbl">
              <thead><tr><th>বার</th>{periods.map((p, i) => <th key={i}>{p.label}<div className="sm mute">{bnTime(p.start)}{p.end ? `–${bnTime(p.end)}` : ''}</div></th>)}</tr></thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d}>
                    <td><b>{DAY_NAMES[d]}</b></td>
                    {periods.map((_, i) => {
                      if (teacherId) {
                        const xs = tCells.get(slotKey(d, i + 1)) ?? [];
                        return <td key={i} className={xs.length > 1 ? 'bad' : ''}>{xs.map((x) => <div key={x.id}><b>{x.subjectId ? subName.get(x.subjectId) ?? '' : ''}</b><div className="sm">{secName.get(x.sectionId)}</div></div>)}</td>;
                      }
                      const x = cell.get(slotKey(d, i + 1));
                      return <td key={i}>{x && <><b>{x.subjectId ? subName.get(x.subjectId) ?? '' : '—'}</b><div className="sm mute">{x.teacherId ? tName.get(x.teacherId) ?? '' : ''}</div></>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {!slots.length && !editing && (sec || teacherId) && <p className="sm mute">এখনো রুটিন বসানো হয়নি{admin && sec ? ' — "সম্পাদনা" চাপুন।' : '।'}</p>}
        </div>

        {clashList.length > 0 && (
          <div className="card noprint">
            <h2>একই সময়ে একাধিক শাখা</h2>
            <div className="list">{clashList.map((c, i) => (
              <div key={i}><span>{DAY_NAMES[c.day]} · {periods[c.period - 1]?.label} পিরিয়ড — <b>{tName.get(c.teacherId)}</b></span><span className="sm">{c.sectionIds.map((s) => secName.get(s)).join(', ')}</span></div>
            ))}</div>
          </div>
        )}

        {admin && (
          <details className="card noprint">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>বার ও পিরিয়ডের সময়</summary>
            <form action={saveRoutineSetup.bind(null, slug, here)} style={{ marginTop: 10 }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: '4px 16px' }}>
                {[6, 0, 1, 2, 3, 4, 5].map((d) => <label key={d} className="sm"><input type="checkbox" name={`d${d}`} defaultChecked={days.includes(d)} /> {DAY_NAMES[d]}</label>)}
              </div>
              <table className="rp-tbl" style={{ marginTop: 10, maxWidth: 520 }}>
                <thead><tr><th>পিরিয়ড</th><th>শুরু</th><th>শেষ</th></tr></thead>
                <tbody>{Array.from({ length: 10 }, (_, i) => (
                  <tr key={i}>
                    <td><input name={`pl${i}`} defaultValue={periods[i]?.label ?? ''} placeholder={i < periods.length ? '' : 'ফাঁকা = নেই'} /></td>
                    <td><input type="time" name={`ps${i}`} defaultValue={periods[i]?.start ?? ''} /></td>
                    <td><input type="time" name={`pe${i}`} defaultValue={periods[i]?.end ?? ''} /></td>
                  </tr>
                ))}</tbody>
              </table>
              <p className="sm mute">পিরিয়ড কমালে শেষের পিরিয়ডের ঘরগুলো রুটিনে আর দেখাবে না (মুছে যায় না, আবার বাড়ালে ফিরে আসে)।</p>
              <SubmitButton>সেভ করুন</SubmitButton>
            </form>
          </details>
        )}
      </main>
    </>
  );
}
