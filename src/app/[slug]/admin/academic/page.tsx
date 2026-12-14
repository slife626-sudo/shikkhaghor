import Link from 'next/link';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { classes, memberships, sections, students, subjects, teacherAssignments, users } from '@/db/schema';
import { ALIA_CLASSES } from '@/lib/alia';
import { getConfig } from '@/lib/config';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import {
  addClass, addSection, addSubject, fixPresetSubjects, assignTeacherForm, deleteClass, deleteSection, deleteSubject, loadPreset, moveClass,
  removeAssignment, toggleClassActive, updateClass, updateSubject,
} from './actions';

export const metadata = { title: 'একাডেমিক সেটআপ' };

const MSG: Record<string, string> = {
  saved: 'সেভ হয়েছে।', added: 'যোগ হয়েছে।', deleted: 'মুছে ফেলা হয়েছে।',
  activated: 'সক্রিয় হয়েছে — নতুন ভর্তি ও অনলাইন আবেদনে আবার দেখাবে।', deactivated: 'নিষ্ক্রিয় হয়েছে — নতুন ভর্তি ও অনলাইন আবেদনে আর দেখাবে না। আগের শিক্ষার্থী ও সব তথ্য আগের মতো আছে।',
  fixed: 'সঠিক বিষয় বসেছে।', fixed_kept: 'সঠিক বিষয় বসেছে। যেসব পুরোনো বিষয়ে নম্বর দেওয়া আছে সেগুলো রাখা হয়েছে — দরকার না হলে নিজে মুছুন।',
};

export default async function AcademicPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; n?: string; c?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const P = term(inst.type, inst.site).program;
  const year = await getCurrentYear(inst.id);
  const base = `${instBase(slug)}/admin/academic`;
  const off = new Set(getConfig(inst.site, inst.type).inactiveClasses);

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
  const total = counts.reduce((a, c) => a + c.n, 0);
  const secsOf = (id: string) => secs.filter((s) => s.classId === id);
  const studentsOf = (id: string) => secsOf(id).reduce((a, s) => a + (nBySec.get(s.id) ?? 0), 0);

  const idx = Math.max(0, cls.findIndex((c) => c.id === sp.c));
  const c = cls[idx];
  const cs = c ? secsOf(c.id) : [];
  const csub = c ? subs.filter((s) => s.classId === c.id) : [];
  // আলিয়া তালিকার নামের শ্রেণিতে তালিকার বাইরের বিষয় থাকলে সতর্কতা
  const presetSubs = c && inst.type === 'alia' ? ALIA_CLASSES.find(([n]) => n === c.name)?.[1] : undefined;
  const mismatch = !!presetSubs && (csub.some((x) => !presetSubs.includes(x.name)) || presetSubs.some((n) => !csub.some((x) => x.name === n)));
  const n = c ? studentsOf(c.id) : 0;
  const secName = new Map(cs.map((s) => [s.id, s.name]));
  const subName = new Map(csub.map((s) => [s.id, s.name]));
  const cAsg = asg.filter((a) => secName.has(a.sectionId))
    .sort((a, b) => (secName.get(a.sectionId) ?? '').localeCompare(secName.get(b.sectionId) ?? '') || Number(b.isClassTeacher) - Number(a.isClassTeacher));

  return (
    <>
      <PageHead title="একাডেমিক সেটআপ" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')} · ${bn(cls.length)}টি ${P} · ${bn(total)} জন শিক্ষার্থী`}>
        <Link className="btn" href={`${base}/year-end`}>বর্ষ সমাপনী ও উন্নীতকরণ</Link>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok === 'preset' ? `${bn(sp.n ?? 0)}টি নতুন ${P} যোগ হয়েছে (আগে থেকে থাকাগুলো বাদ)।` : MSG[sp.ok]}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="acad">
          {/* ---------- বাম: শ্রেণির তালিকা ---------- */}
          <aside className="card clist">
            <div className="hd" style={{ marginBottom: 6 }}><h2>{P}সমূহ</h2><span className="chip">{bn(cls.length)}টি</span></div>
            <nav>
              {cls.map((x) => (
                <Link key={x.id} href={`${base}?c=${x.id}`} className={x.id === c?.id ? 'on' : undefined} aria-current={x.id === c?.id ? 'page' : undefined}
                  style={off.has(x.id) ? { opacity: 0.55 } : undefined}>
                  <b>{x.name}{off.has(x.id) && <small className="chip" style={{ marginLeft: 6 }}>নিষ্ক্রিয়</small>}</b>
                  <span>{taka(x.monthlyFee)} · {bn(studentsOf(x.id))} জন</span>
                </Link>
              ))}
              {cls.length === 0 && <p className="mute sm">এখনো কোনো {P} নেই।</p>}
            </nav>

            <details className="add" open={cls.length === 0}>
              <summary>+ নতুন {P}</summary>
              <form action={addClass.bind(null, slug)} className="stack-f">
                <label className="lb">নাম<input name="name" required placeholder="যেমন দাখিল ১০ম" /></label>
                <label className="lb">শাখা (কমা দিয়ে)<input name="sections" defaultValue="ক" /></label>
                <div className="two">
                  <label className="lb">মাসিক বেতন<input name="monthlyFee" type="number" min={0} defaultValue={0} /></label>
                  <label className="lb">ভর্তি ফি<input name="admissionFee" type="number" min={0} defaultValue={0} /></label>
                </div>
                <label className="lb">বিষয়
                  <select name="copyFrom" defaultValue="auto">
                    <option value="auto">{inst.type === 'alia' ? 'আলিয়া তালিকা অনুযায়ী (নাম মিললে), না হলে বিষয় ছাড়া' : 'বিষয় ছাড়া — পরে যোগ করব'}</option>
                    <option value="none">বিষয় ছাড়া — পরে যোগ করব</option>
                    {cls.map((x) => <option key={x.id} value={x.id}>{x.name}-এর বিষয় কপি করুন</option>)}
                  </select>
                </label>
                <SubmitButton className="btn p s">যোগ করুন</SubmitButton>
              </form>
            </details>
            {inst.type === 'alia' && (
              <form action={loadPreset.bind(null, slug)} className="preset">
                <span className="sm mute">শিশু শ্রেণি – কামিল ও হিফজ বিভাগের যেগুলো নেই সেগুলো বিষয়সহ যোগ হবে।</span>
                <SubmitButton className="btn s">পূর্ণ তালিকা যোগ করুন</SubmitButton>
              </form>
            )}
          </aside>

          {/* ---------- ডান: বাছাই করা শ্রেণি ---------- */}
          {c ? (
            <div className="detail">
              <section className="card">
                <div className="hd">
                  <div>
                    <h2 className="big">{c.name}{off.has(c.id) && <span className="chip" style={{ marginLeft: 8, fontSize: 14 }}>নিষ্ক্রিয়</span>}</h2>
                    <div className="stats">
                      <span><small>মাসিক বেতন</small><b>{taka(c.monthlyFee)}</b></span>
                      <span><small>ভর্তি ফি</small><b>{taka(c.admissionFee)}</b></span>
                      <span><small>শিক্ষার্থী</small><b>{bn(n)}</b></span>
                      <span><small>শাখা</small><b>{bn(cs.length)}</b></span>
                      <span><small>বিষয়</small><b>{bn(csub.length)}</b></span>
                    </div>
                  </div>
                  <div className="row" style={{ flex: 'none', gap: 6 }}>
                    <span className="sm mute">ক্রম</span>
                    <form action={moveClass.bind(null, slug, c.id, -1)}><button className="btn s" disabled={idx === 0} aria-label="ওপরে সরান" title="ওপরে সরান">↑</button></form>
                    <form action={moveClass.bind(null, slug, c.id, 1)}><button className="btn s" disabled={idx === cls.length - 1} aria-label="নিচে সরান" title="নিচে সরান">↓</button></form>
                  </div>
                </div>

                {presetSubs && mismatch && (
                  <div className="alert" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 12 }}>
                    <span>
                      <b>এই {P}র বিষয় তালিকার সাথে মিলছে না।</b> সম্ভবত অন্য {P} থেকে কপি হয়েছে
                      ({csub.map((x) => x.name).join(', ') || 'কোনো বিষয় নেই'})। {c.name}-এর বিষয় হওয়ার কথা: {presetSubs.join(', ')}।
                      <br /><small className="mute">ঠিক করলে তালিকার বাইরের বিষয় সরবে (যেটায় নম্বর দেওয়া আছে সেটা থাকবে) আর তালিকার বিষয় যোগ হবে।</small>
                    </span>
                    <form action={fixPresetSubjects.bind(null, slug, c.id)}><SubmitButton className="btn s p">সঠিক বিষয় বসান</SubmitButton></form>
                  </div>
                )}
                <form action={updateClass.bind(null, slug, c.id)} className="editrow">
                  <label className="lb">{P}র নাম<input name="name" defaultValue={c.name} required /></label>
                  <label className="lb">মাসিক বেতন (৳)<input name="monthlyFee" type="number" min={0} defaultValue={c.monthlyFee} /></label>
                  <label className="lb">ভর্তি ফি (৳)<input name="admissionFee" type="number" min={0} defaultValue={c.admissionFee} /></label>
                  <SubmitButton className="btn p">সেভ করুন</SubmitButton>
                </form>
                <form action={toggleClassActive.bind(null, slug, c.id, off.has(c.id))} className="row" style={{ marginTop: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: off.has(c.id) ? '#fff6e5' : 'var(--bg)' }}>
                  <span style={{ flex: '1 1 260px' }}>
                    <b>{off.has(c.id) ? `এই ${P} এখন নিষ্ক্রিয়` : `এই ${P} সক্রিয়`}</b><br />
                    <small className="mute">নিষ্ক্রিয় {P} নতুন ভর্তি ও অনলাইন ভর্তির আবেদনে দেখায় না। আগের শিক্ষার্থী, হাজিরা, ফি ও ফলাফল আগের মতো থাকে।</small>
                  </span>
                  <SubmitButton className={off.has(c.id) ? 'btn p' : 'btn'}>{off.has(c.id) ? 'সক্রিয় করুন' : 'নিষ্ক্রিয় করুন'}</SubmitButton>
                </form>
                <div className="hd" style={{ margin: '10px 0 0' }}>
                  <p className="sm mute" style={{ margin: 0 }}>নতুন বেতন পরের মাসের ইনভয়েস থেকে কার্যকর হবে; আগের ইনভয়েস বদলাবে না।</p>
                  {n === 0 && <form action={deleteClass.bind(null, slug, c.id)}><button className="btn s d">এই {P} মুছুন</button></form>}
                </div>
              </section>

              <div className="g2">
                {/* শাখা */}
                <section className="card">
                  <div className="hd"><h3 style={{ margin: 0 }}>শাখা</h3></div>
                  <table className="tbl">
                    <thead><tr><th>শাখা</th><th className="r">শিক্ষার্থী</th><th>শ্রেণি শিক্ষক</th><th /></tr></thead>
                    <tbody>
                      {cs.map((s) => {
                        const ct = asg.find((x) => x.sectionId === s.id && x.isClassTeacher);
                        const k = nBySec.get(s.id) ?? 0;
                        return (
                          <tr key={s.id}>
                            <td><b>{s.name}</b></td>
                            <td className="r">{bn(k)}</td>
                            <td>{ct ? tName.get(ct.membershipId) : <span className="mute">—</span>}</td>
                            <td className="r">
                              {!k && cs.length > 1 && (
                                <form action={deleteSection.bind(null, slug, s.id)}><button className="ib d" aria-label={`শাখা ${s.name} মুছুন`} title="মুছুন">✕</button></form>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <form action={addSection.bind(null, slug, c.id)} className="inl">
                    <input name="name" required placeholder="নতুন শাখার নাম, যেমন খ" aria-label="নতুন শাখার নাম" />
                    <SubmitButton className="btn s">শাখা যোগ</SubmitButton>
                  </form>
                </section>

                {/* শিক্ষকের দায়িত্ব */}
                <section className="card">
                  <div className="hd"><h3 style={{ margin: 0 }}>শিক্ষকের দায়িত্ব</h3></div>
                  {cAsg.length > 0 ? (
                    <table className="tbl">
                      <thead><tr><th>শাখা</th><th>দায়িত্ব</th><th>শিক্ষক</th><th /></tr></thead>
                      <tbody>
                        {cAsg.map((a) => (
                          <tr key={a.id}>
                            <td>{secName.get(a.sectionId)}</td>
                            <td>{a.isClassTeacher ? <span className="chip">শ্রেণি শিক্ষক</span> : subName.get(a.subjectId ?? '') ?? '—'}</td>
                            <td>{tName.get(a.membershipId)}</td>
                            <td className="r"><form action={removeAssignment.bind(null, slug, a.id)}><button className="ib d" aria-label="দায়িত্ব সরান" title="সরান">✕</button></form></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <p className="mute sm" style={{ margin: '0 0 8px' }}>এখনো কাউকে দায়িত্ব দেওয়া হয়নি।</p>}
                  <p className="sm mute" style={{ margin: '0 0 4px' }}>শ্রেণি শিক্ষক পুরো শাখার দায়িত্বে — সব বিষয়ের নম্বর দিতে পারেন। বিষয় শিক্ষক শুধু নিজের বিষয়ের নম্বর দেন। দুজনেই শাখার হাজিরা নিতে পারেন। একজনকে কয়েকটা দায়িত্ব দেওয়া যায়।</p>
                  {teachers.length > 0 ? (
                    <form action={assignTeacherForm.bind(null, slug)} className="assign">
                      <label className="lb">শাখা<select name="sectionId">{cs.map((s) => <option key={s.id} value={s.id}>শাখা {s.name}</option>)}</select></label>
                      <label className="lb">কী দায়িত্ব
                        <select name="subjectId">
                          <option value="class-teacher">শ্রেণি শিক্ষক (পুরো শাখার)</option>
                          {csub.length > 0 && (
                            <optgroup label="বিষয় শিক্ষক — কোন বিষয় পড়াবেন">
                              {csub.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </optgroup>
                          )}
                        </select>
                      </label>
                      <label className="lb">শিক্ষক<select name="membershipId">{teachers.map((t) => <option key={t.mid} value={t.mid}>{t.name}</option>)}</select></label>
                      <SubmitButton className="btn s p">বরাদ্দ</SubmitButton>
                    </form>
                  ) : (
                    <p className="sm mute">দায়িত্ব দিতে আগে <Link href={`${instBase(slug)}/admin/users`}>কর্মচারী ও লগইন</Link> পাতা থেকে শিক্ষক যোগ করুন।</p>
                  )}
                </section>
              </div>

              {/* বিষয় */}
              <section className="card">
                <div className="hd">
                  <h3 style={{ margin: 0 }}>বিষয় ও পূর্ণমান</h3>
                  <span className="sm mute">মোট পূর্ণমান {bn(csub.reduce((a, s) => a + s.fullMarks, 0))}</span>
                </div>
                <div className="scroll">
                  <table className="tbl subj">
                    <thead><tr><th style={{ width: 44 }}>#</th><th>বিষয়ের নাম</th><th style={{ width: 120 }}>পূর্ণমান</th><th style={{ width: 130 }} /></tr></thead>
                    <tbody>
                      {csub.map((s, i) => (
                        <tr key={s.id}>
                          <td className="mute">{bn(i + 1)}</td>
                          <td><input form={`sub-${s.id}`} name="name" defaultValue={s.name} required aria-label="বিষয়ের নাম" /></td>
                          <td><input form={`sub-${s.id}`} name="fullMarks" type="number" min={1} max={1000} defaultValue={s.fullMarks} aria-label="পূর্ণমান" /></td>
                          <td className="r">
                            <span className="acts">
                              <form id={`sub-${s.id}`} action={updateSubject.bind(null, slug, s.id)}><SubmitButton className="btn s" pendingText="…">সেভ</SubmitButton></form>
                              <form action={deleteSubject.bind(null, slug, s.id)}><button className="ib d" aria-label={`${s.name} মুছুন`} title="মুছুন">✕</button></form>
                            </span>
                          </td>
                        </tr>
                      ))}
                      <tr className="newrow">
                        <td className="mute">+</td>
                        <td><input form="sub-new" name="name" required placeholder="নতুন বিষয়ের নাম" aria-label="নতুন বিষয়ের নাম" /></td>
                        <td><input form="sub-new" name="fullMarks" type="number" min={1} max={1000} defaultValue={100} aria-label="পূর্ণমান" /></td>
                        <td className="r"><form id="sub-new" action={addSubject.bind(null, slug, c.id)}><SubmitButton className="btn s p" pendingText="…">যোগ করুন</SubmitButton></form></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : (
            <div className="card empty">বাম পাশ থেকে নতুন {P} যোগ করুন{inst.type === 'alia' ? ' বা "পূর্ণ তালিকা যোগ করুন" চাপুন' : ''}।</div>
          )}
        </div>
      </main>
    </>
  );
}
