import { and, desc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { academicYears, admissionApplications, classes, exams, invoices, payments, sections, students } from '@/db/schema';
import { studentYears } from '@/db/schema-years';
import { orEmpty } from '@/lib/db-ready';
import { ACTION_OUTCOME } from '@/lib/promotion';
import { AttendanceCalendar } from '@/components/AttendanceCalendar';
import { SubmitButton } from '@/components/SubmitButton';
import { PageHead } from '@/components/PageHead';
import { PayForm } from '@/components/PayForm';
import { bn, bnDate, taka } from '@/lib/format';
import { permsFor } from '@/lib/perms-server';
import { term } from '@/lib/terms';
import { deleteStudent, enableGuardianLogin, resetGuardianPassword, setStudentStatus, takePayment } from '../actions';
import { instBase } from '@/lib/paths';

export default async function StudentProfile({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ e?: string; new?: string; saved?: string; ok?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, role, canDelete } = await permsFor(slug);
  const s = await db.query.students.findFirst({
    where: and(eq(students.id, id), eq(students.institutionId, inst.id)),
    with: { class: true, section: true, guardian: true, photo: true },
  });
  if (!s) notFound();
  const year = await db.query.academicYears.findFirst({ where: eq(academicYears.id, s.yearId) });
  // আগের শিক্ষাবর্ষগুলোতে কোন শ্রেণি/রোলে ছিল (বর্ষ সমাপনীর পর); SQL আপডেট না থাকলে ফাঁকা
  const history = await orEmpty(db.select({ h: studentYears, year: academicYears.name, start: academicYears.startDate, cls: classes.name, sec: sections.name })
    .from(studentYears).innerJoin(academicYears, eq(academicYears.id, studentYears.yearId))
    .innerJoin(classes, eq(classes.id, studentYears.classId)).innerJoin(sections, eq(sections.id, studentYears.sectionId))
    .where(eq(studentYears.studentId, s.id)).orderBy(desc(academicYears.startDate)));
  const yearClass = new Map(history.map((x) => [x.h.yearId, x.h.classId]));
  const [inv, pays, exs, [app]] = await Promise.all([
    db.query.invoices.findMany({ where: eq(invoices.studentId, s.id), orderBy: desc(invoices.dueDate) }),
    db.query.payments.findMany({ where: eq(payments.studentId, s.id), orderBy: desc(payments.createdAt), limit: 20 }),
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), inArray(exams.yearId, [...new Set([s.yearId, ...yearClass.keys()])])), orderBy: desc(exams.createdAt) }),
    db.select({ id: admissionApplications.id, no: admissionApplications.appNo }).from(admissionApplications)
      .where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.studentId, s.id))).limit(1),
  ]);
  const base = `${instBase(slug)}/admin`;
  const due = inv.filter((i) => i.amount > i.paid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueTotal = due.reduce((a, i) => a + i.amount - i.paid, 0);
  const canCollect = role !== 'teacher';

  return (
    <>
      <PageHead title={s.name} sub={`${s.class.name} · ${s.section.name} · রোল ${bn(s.roll)} · আইডি ${bn(s.code)}`}>
        {role === 'admin' && <Link className="btn" href={`${base}/students/${s.id}/edit`}>সম্পাদনা</Link>}
        {role !== 'teacher' && <Link className="btn" href={`${base}/students/id-cards?st=${s.id}`}>আইডি কার্ড</Link>}
      </PageHead>
      <main className="page">
        {sp.new && <p className="alert ok">{sp.new === 'entry' ? 'যোগ হয়েছে (প্রাথমিক ডাটা এন্ট্রি মোড — কোনো ইনভয়েস বসেনি)।' : 'ভর্তি সম্পন্ন হয়েছে। ভর্তি ফি ও চলতি মাসের বেতনের ইনভয়েস তৈরি হয়েছে।'}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {sp.saved && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.ok && <p className="alert ok">{{
          'guardian-new': 'অভিভাবকের লগইন চালু হয়েছে। মোবাইল নম্বর আর অস্থায়ী পাসওয়ার্ডটা তাঁকে জানিয়ে দিন — প্রথম লগইনে তিনি নিজের পাসওয়ার্ড বানাবেন।',
          'guardian-linked': 'এই নম্বরে আগে থেকেই অ্যাকাউন্ট ছিল — অভিভাবক তাঁর পুরোনো পাসওয়ার্ড দিয়েই পোর্টালে ঢুকবেন।',
          'guardian-reset': 'অভিভাবকের পাসওয়ার্ড রিসেট হয়েছে।',
        }[sp.ok] ?? 'সেভ হয়েছে।'}</p>}
        {s.status !== 'active' && <p className="alert bad">এই শিক্ষার্থী এখন {s.status === 'left' ? 'প্রতিষ্ঠান ছেড়ে গেছে' : 'পাস করে বেরিয়ে গেছে'} — তালিকা, হাজিরা ও ইনভয়েসে আসবে না।</p>}
        <div className="g2">
          <div className="card">
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
              <div className="av" style={{ width: 72, height: 72 }}>
                {s.photo?.url ? <img src={s.photo.url} alt="" /> : s.name[0]}
              </div>
              <div><h2 style={{ margin: 0 }}>{s.name}</h2><span className="mute">{term(inst.type, inst.site).program}: {s.class.name} · {s.section.name}</span></div>
            </div>
            <div className="fg">
              {[
                ['পিতা / অভিভাবক', s.guardian.name], ['মোবাইল', bn(s.guardian.phone)], ['জন্ম তারিখ', bnDate(s.dob)],
                ['রক্তের গ্রুপ', s.bloodGroup ?? '—'], ['ধর্ম', s.religion ?? '—'], ['ঠিকানা', s.address ?? '—'],
                ['শিক্ষাবর্ষ / সেশন', bn(year?.name ?? '—')], ['ভর্তির তারিখ', bnDate(s.admittedOn)], ['বেতনে ছাড়', s.discountPct ? `${bn(s.discountPct)}%` : 'নেই'],
              ].map(([k, v]) => <div key={k}><div className="sm mute">{k}</div><b>{v}</b></div>)}
            </div>
            {app && role === 'admin' && (
              <p className="sm" style={{ marginTop: 12 }}>
                <Link href={`${base}/admissions/${app.id}`}>অনলাইন ভর্তির আবেদন দেখুন (নং {bn(app.no)}) — পিতা-মাতা, জন্মনিবন্ধন, আগের প্রতিষ্ঠান ইত্যাদি →</Link>
              </p>
            )}
          </div>

          <div className="card" id="pay" style={{ scrollMarginTop: 16 }}>
            <div className="hd"><h2>বকেয়া</h2><b className={dueTotal ? 'bad' : 'ok'} style={{ fontSize: 22 }}>{dueTotal ? taka(dueTotal) : 'নেই'}</b></div>
            {due.length > 0 && canCollect
              ? <PayForm action={takePayment.bind(null, slug)} studentId={s.id} invoices={due.map((i) => ({ id: i.id, label: i.label, due: i.amount - i.paid }))} />
              : due.length > 0 && <div className="list">{due.map((i) => <div key={i.id}><span>{i.label}</span><b>{taka(i.amount - i.paid)}</b></div>)}</div>}
            {canCollect && <p className="sm"><Link href={`${base}/finance/statement/${s.id}`}>পুরো হিসাব বিবরণী, মওকুফ ও রসিদ বাতিল →</Link></p>}
          </div>
        </div>

        <div className="card">
          <h2>হাজিরা — গত ৫ সপ্তাহ</h2>
          <AttendanceCalendar studentId={s.id} />
        </div>

        <div className="g2">
          <div className="card">
            <h2>পরীক্ষার ফল</h2>
            <div className="list">
              {exs.map((ex) => (
                <div key={ex.id}>
                  <span>{ex.name} {ex.published ? <span className="chip">প্রকাশিত</span> : <span className="chip">খসড়া</span>}</span>
                  <Link className="sm" href={`${base}/exams/${ex.id}/cards?c=${(ex.yearId === s.yearId ? undefined : yearClass.get(ex.yearId)) ?? s.classId}&st=${s.id}`}>রিপোর্ট কার্ড</Link>
                </div>
              ))}
              {!exs.length && <p className="mute">এ শিক্ষাবর্ষে এখনো কোনো পরীক্ষা নেই।</p>}
            </div>
            {history.length > 0 && <>
              <h2 style={{ marginTop: 18 }}>আগের শিক্ষাবর্ষ</h2>
              <div className="list">
                {history.map((x) => (
                  <div key={x.h.yearId}><span>{bn(x.year)} · {x.cls} · {x.sec} · রোল {bn(x.h.roll)}</span><b className="sm">{ACTION_OUTCOME[x.h.outcome]}</b></div>
                ))}
              </div>
            </>}
          </div>
          {role === 'admin' && (
            <div className="card">
              <h2>অভিভাবকের লগইন</h2>
              {s.guardian.userId ? (
                <>
                  <p>চালু আছে — অভিভাবক <b>{bn(s.guardian.phone)}</b> নম্বর দিয়ে লগইন করে পোর্টালে সন্তানের হাজিরা, ফল, বকেয়া আর নোটিশ দেখেন।</p>
                  <form action={resetGuardianPassword.bind(null, slug, s.id)} className="row">
                    <label className="lb">নতুন অস্থায়ী পাসওয়ার্ড<input name="password" required minLength={8} autoComplete="new-password" /></label>
                    <SubmitButton className="btn s">পাসওয়ার্ড রিসেট</SubmitButton>
                  </form>
                </>
              ) : (
                <form action={enableGuardianLogin.bind(null, slug, s.id)}>
                  <p className="sm">লগইন আইডি হবে অভিভাবকের মোবাইল <b>{bn(s.guardian.phone)}</b>। একটা অস্থায়ী পাসওয়ার্ড দিন — প্রথম লগইনে তিনি নিজেরটা বানাবেন। ভাইবোন থাকলে একই লগইনে সবাইকে দেখবেন।</p>
                  <div className="row">
                    <label className="lb">অস্থায়ী পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)<input name="password" minLength={8} autoComplete="new-password" /></label>
                    <SubmitButton className="btn s p">লগইন চালু করুন</SubmitButton>
                  </div>
                </form>
              )}
              <h3 style={{ marginTop: 18 }}>অবস্থা</h3>
              <form action={setStudentStatus.bind(null, slug, s.id)} className="row">
                <select name="status" defaultValue={s.status} aria-label="অবস্থা">
                  <option value="active">অধ্যয়নরত</option><option value="left">প্রতিষ্ঠান ছেড়ে গেছে</option><option value="graduated">পাস করে বেরিয়েছে</option>
                </select>
                <SubmitButton className="btn s">বদলান</SubmitButton>
              </form>
              {canDelete && (
                <details style={{ marginTop: 14 }}>
                  <summary className="sm bad" style={{ cursor: 'pointer' }}>শিক্ষার্থী একেবারে মুছুন (ভুল ভর্তি হলে)</summary>
                  <form action={deleteStudent.bind(null, slug, s.id)} className="row" style={{ marginTop: 8 }}>
                    <p className="sm mute" style={{ flex: '1 1 100%', margin: 0 }}>হাজিরা, নম্বর আর পরিশোধ-না-হওয়া ইনভয়েস সাথে মুছে যাবে, ফেরত আনা যাবে না। কোনো রসিদ থাকলে মোছা যায় না — তখন ওপরে "অবস্থা" বদলান।</p>
                    <label className="lb">নিশ্চিত করতে রোল নম্বর লিখুন ({bn(s.roll)})<input name="confirm" inputMode="numeric" required autoComplete="off" /></label>
                    <SubmitButton className="btn s d">মুছে ফেলুন</SubmitButton>
                  </form>
                </details>
              )}
            </div>
          )}
        </div>

        <div className="g2">
          <div className="card scroll">
            <h2>ফি লেজার</h2>
            <table className="stack">
              <thead><tr><th>তারিখ</th><th>বিবরণ</th><th className="r">ধার্য</th><th className="r">পরিশোধ</th></tr></thead>
              <tbody>{inv.map((i) => (
                <tr key={i.id}>
                  <td data-l="তারিখ">{bnDate(i.dueDate)}</td><td data-l="বিবরণ">{i.label}</td>
                  <td data-l="ধার্য" className="r">{taka(i.amount)}</td>
                  <td data-l="পরিশোধ" className={'r ' + (i.paid >= i.amount ? 'ok' : i.paid ? 'warn' : 'bad')}>{taka(i.paid)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="card">
            <h2>রসিদ</h2>
            <div className="list">
              {pays.length ? pays.map((p) => (
                <div key={p.id}>
                  <span>{p.receiptNo}<br /><small className="mute">{bnDate(p.paidOn)} · {p.method}</small></span>
                  <span><b>{taka(p.amount)}</b> <Link className="sm" href={`${base}/receipts/${p.id}`}>দেখুন</Link></span>
                </div>
              )) : <p className="mute">এখনো কোনো রসিদ নেই।</p>}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
