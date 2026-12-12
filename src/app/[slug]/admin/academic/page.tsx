import { asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { classes, memberships, sections, students, subjects, teacherAssignments, users } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, taka } from '@/lib/format';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import {
  addClass, addSection, addSubject, assignTeacher, deleteClass, deleteSection, deleteSubject, loadPreset, moveClass,
  removeAssignment, updateClass, updateSubject,
} from './actions';

export const metadata = { title: 'একাডেমিক সেটআপ' };

const MSG: Record<string, string> = { saved: 'সেভ হয়েছে।', added: 'যোগ হয়েছে।', deleted: 'মুছে ফেলা হয়েছে।' };

export default async function AcademicPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; n?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const P = term(inst.type).program;
  const year = await getCurrentYear(inst.id);

  const [cls, secs, subs, counts, teachers, asg] = await Promise.all([
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }),
    db.query.sections.findMany({ where: eq(sections.institutionId, inst.id), orderBy: asc(sections.name) }),
    db.query.subjects.findMany({ where: eq(subjects.institutionId, inst.id), orderBy: asc(subjects.sortOrder) }),
    db.select({ sec: students.sectionId, n: sql<number>`count(*)`.mapWith(Number) })
      .from(students).where(eq(students.institutionId, inst.id)).groupBy(students.sectionId),
    db.select({ mid: memberships.id, name: users.name, designation: memberships.designation })
      .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.institutionId, inst.id)).orderBy(asc(users.name)),
    db.query.teacherAssignments.findMany({ where: eq(teacherAssignments.institutionId, inst.id) }),
  ]);
  const nBySec = new Map(counts.map((c) => [c.sec, c.n]));
  const tName = new Map(teachers.map((t) => [t.mid, t.name]));
  const subName = new Map(subs.map((s) => [s.id, s.name]));
  const total = counts.reduce((a, c) => a + c.n, 0);

  return (
    <>
      <PageHead title="একাডেমিক সেটআপ" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')} · ${bn(cls.length)}টি ${P} · ${bn(total)} জন শিক্ষার্থী`} />
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok === 'preset' ? `${bn(sp.n ?? 0)}টি নতুন ${P} যোগ হয়েছে (আগে থেকে থাকাগুলো বাদ)।` : MSG[sp.ok]}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="g2">
          <form action={addClass.bind(null, slug)} className="card">
            <h2>নতুন {P}</h2>
            <div className="fg">
              <label>নাম<input name="name" required placeholder="যেমন দাখিল ১০ম" /></label>
              <label>শাখা (কমা দিয়ে)<input name="sections" defaultValue="ক" /></label>
              <label>মাসিক বেতন (টাকা)<input name="monthlyFee" type="number" min={0} defaultValue={0} /></label>
              <label>ভর্তি ফি (টাকা)<input name="admissionFee" type="number" min={0} defaultValue={0} /></label>
            </div>
            <p className="sm mute">নতুন {P}তে প্রথম {P}র বিষয়গুলো বসে যাবে, পরে বদলাতে পারবেন।</p>
            <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
          </form>
          {inst.type === 'alia' && (
            <form action={loadPreset.bind(null, slug)} className="card">
              <h2>আলিয়া মাদ্রাসার পূর্ণ তালিকা</h2>
              <p>ইবতেদায়ি ১ম থেকে কামিল ২য় বর্ষ পর্যন্ত সব {P} একবারে যোগ হবে, সাথে প্রতিটি স্তরের প্রচলিত বিষয় আর হিফজ বিভাগ। যেগুলো আগে থেকে আছে সেগুলো বাদ যাবে — কিছু মুছবে না।</p>
              <p className="sm mute">বেতন ০ টাকা দিয়ে যোগ হবে — পরে প্রতিটির পাশে বসিয়ে নেবেন।</p>
              <div className="actions"><SubmitButton className="btn">পূর্ণ তালিকা যোগ করুন</SubmitButton></div>
            </form>
          )}
        </div>

        {cls.map((c, i) => {
          const cs = secs.filter((s) => s.classId === c.id);
          const csub = subs.filter((s) => s.classId === c.id);
          const n = cs.reduce((a, s) => a + (nBySec.get(s.id) ?? 0), 0);
          return (
            <section key={c.id} className="card">
              <div className="hd">
                <div><h2 style={{ margin: 0 }}>{c.name}</h2><span className="mute sm">{bn(n)} জন · মাসিক {taka(c.monthlyFee)} · ভর্তি {taka(c.admissionFee)}</span></div>
                <span className="row" style={{ flex: 'none' }}>
                  <form action={moveClass.bind(null, slug, c.id, -1)}><button className="btn s" disabled={i === 0} aria-label="ওপরে">↑</button></form>
                  <form action={moveClass.bind(null, slug, c.id, 1)}><button className="btn s" disabled={i === cls.length - 1} aria-label="নিচে">↓</button></form>
                </span>
              </div>

              <details>
                <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>নাম ও ফি বদলান</summary>
                <form action={updateClass.bind(null, slug, c.id)} className="row" style={{ marginTop: 10 }}>
                  <label className="lb">নাম<input name="name" defaultValue={c.name} required /></label>
                  <label className="lb">মাসিক বেতন<input name="monthlyFee" type="number" min={0} defaultValue={c.monthlyFee} /></label>
                  <label className="lb">ভর্তি ফি<input name="admissionFee" type="number" min={0} defaultValue={c.admissionFee} /></label>
                  <SubmitButton className="btn s p">সেভ</SubmitButton>
                </form>
                <p className="sm mute">নতুন বেতন পরের মাসের ইনভয়েস থেকে কার্যকর হবে; আগের ইনভয়েস বদলাবে না।</p>
                {n === 0 && <form action={deleteClass.bind(null, slug, c.id)}><button className="btn s d">এই {P} মুছুন</button></form>}
              </details>

              <h3 style={{ marginTop: 14 }}>শাখা ও দায়িত্ব</h3>
              <div className="list">
                {cs.map((s) => {
                  const a = asg.filter((x) => x.sectionId === s.id);
                  const ct = a.find((x) => x.isClassTeacher);
                  return (
                    <div key={s.id} style={{ display: 'block' }}>
                      <div className="hd" style={{ margin: 0 }}>
                        <span><b>শাখা {s.name}</b> <span className="mute sm">· {bn(nBySec.get(s.id) ?? 0)} জন · শ্রেণি শিক্ষক: {ct ? tName.get(ct.membershipId) : 'নেই'}</span></span>
                        {!nBySec.get(s.id) && cs.length > 1 && (
                          <form action={deleteSection.bind(null, slug, s.id)}><button className="btn s d">শাখা মুছুন</button></form>
                        )}
                      </div>
                      {a.filter((x) => !x.isClassTeacher).length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          {a.filter((x) => !x.isClassTeacher).map((x) => (
                            <form key={x.id} action={removeAssignment.bind(null, slug, x.id)} style={{ display: 'inline' }}>
                              <span className="chip">{x.subjectId ? subName.get(x.subjectId) : ''}: {tName.get(x.membershipId)} <button className="btn s" style={{ minHeight: 24, padding: '0 6px', border: 0, background: 'none' }} aria-label="সরান">✕</button></span>
                            </form>
                          ))}
                        </div>
                      )}
                      {teachers.length > 0 && (
                        <form action={assignTeacher.bind(null, slug, s.id)} className="row" style={{ marginTop: 6 }}>
                          <select name="membershipId" aria-label="শিক্ষক">{teachers.map((t) => <option key={t.mid} value={t.mid}>{t.name}</option>)}</select>
                          <select name="subjectId" aria-label="দায়িত্ব">
                            <option value="class-teacher">শ্রেণি শিক্ষক</option>
                            {csub.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                          </select>
                          <SubmitButton className="btn s">বরাদ্দ</SubmitButton>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
              <form action={addSection.bind(null, slug, c.id)} className="row" style={{ marginTop: 8 }}>
                <label className="lb">নতুন শাখা<input name="name" required placeholder="যেমন খ" /></label>
                <SubmitButton className="btn s">যোগ</SubmitButton>
              </form>

              <h3 style={{ marginTop: 14 }}>বিষয় ({bn(csub.length)}টি)</h3>
              <div className="list">
                {csub.map((s) => (
                  <div key={s.id}>
                    <form action={updateSubject.bind(null, slug, s.id)} className="row" style={{ flex: 1 }}>
                      <input name="name" defaultValue={s.name} aria-label="বিষয়ের নাম" />
                      <label className="lb" style={{ flex: '0 0 110px' }}>পূর্ণমান<input name="fullMarks" type="number" min={1} max={1000} defaultValue={s.fullMarks} /></label>
                      <SubmitButton className="btn s">সেভ</SubmitButton>
                    </form>
                    <form action={deleteSubject.bind(null, slug, s.id)}><button className="btn s d" aria-label="মুছুন">✕</button></form>
                  </div>
                ))}
              </div>
              <form action={addSubject.bind(null, slug, c.id)} className="row" style={{ marginTop: 8 }}>
                <label className="lb">নতুন বিষয়<input name="name" required /></label>
                <label className="lb" style={{ flex: '0 0 110px' }}>পূর্ণমান<input name="fullMarks" type="number" min={1} defaultValue={100} /></label>
                <SubmitButton className="btn s">যোগ</SubmitButton>
              </form>
            </section>
          );
        })}
        {teachers.length === 0 && <p className="alert">শিক্ষককে শাখা ও বিষয় বরাদ্দ করতে আগে "কর্মচারী ও লগইন" পাতা থেকে শিক্ষক যোগ করুন।</p>}
      </main>
    </>
  );
}
