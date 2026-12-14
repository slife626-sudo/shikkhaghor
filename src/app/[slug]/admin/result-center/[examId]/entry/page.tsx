import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { exams, students, subjects } from '@/db/schema';
import { resultEntries, resultSubmissions } from '@/db/schema-results';
import { ComponentMarksSheet } from '@/components/ComponentMarksSheet';
import { PageHead } from '@/components/PageHead';
import { ResultNav } from '@/components/ResultNav';
import { SubmitButton } from '@/components/SubmitButton';
import { allowedSections } from '@/lib/attendance';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { canMark, markPermissions } from '@/lib/permissions';
import { getSettings, loadSubjects, STATUS_LABEL } from '@/lib/result-center';
import { componentsOf, passOf } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { importPasted, saveEntries } from '../../actions';
import { CLOSED_YEAR_TEXT, isClosedYear } from '@/lib/years';

export const metadata = { title: 'নম্বর এন্ট্রি — ফলাফল কেন্দ্র' };

export default async function EntryPage({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ s?: string; sub?: string; ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, ctx.inst.id)) });
  if (!ex) notFound();
  const settings = await getSettings(ctx.inst.id, ex.id);
  if (!settings) notFound();
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  // উন্নীতকরণের পর আগের বছরের পরীক্ষা — এখনকার শিক্ষার্থী দেখালে ভুল হতো
  if (await isClosedYear(ctx.inst.id, ex.yearId)) {
    return (<><PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} /><main className="page"><ResultNav base={base} active="/entry" admin={ctx.role === 'admin'} /><p className="alert">{CLOSED_YEAR_TEXT}</p></main></>);
  }
  const admin = ctx.role === 'admin';

  const perm = await markPermissions(ctx);
  const secs = await allowedSections(ctx);
  const allSubs = await db.query.subjects.findMany({ where: eq(subjects.institutionId, ctx.inst.id), orderBy: asc(subjects.sortOrder) });
  const options = secs
    .map((s) => ({ ...s, subs: allSubs.filter((x) => x.classId === s.classId && canMark(perm, s.id, x.id)) }))
    .filter((s) => s.subs.length);
  if (!options.length) {
    return (<><PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} /><main className="page"><ResultNav base={base} active="/entry" admin={admin} /><p className="alert">আপনাকে কোনো বিষয় বরাদ্দ করা হয়নি।</p></main></>);
  }
  const sec = options.find((o) => o.id === sp.s) ?? options[0];
  const sub = sec.subs.find((x) => x.id === sp.sub) ?? sec.subs[0];
  const rule = (await loadSubjects(ctx.inst.id, ex.id, sec.classId)).find((x) => x.subjectId === sub.id)!;
  const comps = componentsOf(rule);

  const list = await db.query.students.findMany({ where: and(eq(students.sectionId, sec.id), eq(students.status, 'active')), orderBy: asc(students.roll) });
  const [ent, [submission]] = await Promise.all([
    list.length
      ? db.select().from(resultEntries).where(and(eq(resultEntries.examId, ex.id), eq(resultEntries.subjectId, sub.id), inArray(resultEntries.studentId, list.map((s) => s.id))))
      : Promise.resolve([]),
    db.select().from(resultSubmissions).where(and(eq(resultSubmissions.examId, ex.id), eq(resultSubmissions.sectionId, sec.id), eq(resultSubmissions.subjectId, sub.id))),
  ]);
  const em = new Map(ent.map((e) => [`${e.studentId}|${e.component}`, e]));

  // ৪র্থ বিষয় হলে শুধু যারা এটা নিয়েছে; শিক্ষার্থী নিজে কোনটা নিয়েছে সেটা ৪র্থ বিষয় পাতায় ঠিক হয়
  const lockReason =
    settings.status === 'approved' || settings.status === 'published' ? `ফলাফল ${STATUS_LABEL[settings.status]} — নম্বর বন্ধ।`
      : !admin && settings.status === 'review' ? 'যাচাই চলছে — এখন শুধু অ্যাডমিন সংশোধন করতে পারেন।'
        : !admin && submission ? 'এই বিষয়ের নম্বর জমা দেওয়া হয়েছে। বদলাতে অ্যাডমিনকে খুলে দিতে বলুন।'
          : '';
  const q = `s=${sec.id}&sub=${sub.id}`;

  return (
    <>
      <PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} sub={`${sec.label} · ${sub.name}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/result-center`}>← সব পরীক্ষা</Link>
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="/entry" admin={admin} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {lockReason && <p className="alert">{lockReason}</p>}
        {submission && !lockReason && <p className="alert">শিক্ষক এই বিষয়ের নম্বর জমা দিয়েছেন — আপনি অ্যাডমিন হিসেবে সংশোধন করলে তা অডিটে থাকবে।</p>}

        <form className="card row" action={`${base}/entry`}>
          <label className="lb">শ্রেণি ও শাখা
            <select name="s" defaultValue={sec.id}>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </label>
          <label className="lb">বিষয়
            <select name="sub" defaultValue={sub.id}>{sec.subs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
          <button className="btn">দেখুন</button>
        </form>

        <div className="card">
          {rule.kind === 'optional' && <p className="sm mute">এটা ঐচ্ছিক (৪র্থ) বিষয় — যারা এটা নেয়নি তাদের ঘর ফাঁকা রাখুন, তাদের ফলে এটা ধরা হবে না।</p>}
          {list.length ? (
            <ComponentMarksSheet
              key={sec.id + sub.id}
              action={saveEntries.bind(null, slug, ex.id, sec.id, sub.id)}
              comps={comps} pass={passOf(rule, settings.passPct)} scale={settings.scale} componentPass={settings.componentPass}
              locked={Boolean(lockReason)} canSubmit={!admin && !submission}
              rows={list.map((s) => ({
                id: s.id, roll: s.roll, name: s.name,
                values: Object.fromEntries(comps.map((c) => {
                  const e = em.get(`${s.id}|${c.key}`);
                  return [c.key, e ? (e.absent ? 'AB' : e.marks == null ? '' : String(e.marks)) : ''];
                })),
              }))}
            />
          ) : <p className="empty">এই শাখায় কোনো শিক্ষার্থী নেই।</p>}
        </div>

        {!lockReason && list.length > 0 && (
          <details className="card">
            <summary><b>Excel থেকে একসাথে পেস্ট করুন</b></summary>
            <p className="sm">
              প্রতি লাইনে: <b>রোল</b>{comps.map((c) => <span key={c.key}>, <b>{c.label}</b></span>)}।
              Excel-এ কলামগুলো বাছাই করে কপি করে এখানে পেস্ট করুন। অনুপস্থিত হলে AB। যে ঘর ফাঁকা, সেটার আগের নম্বর বদলাবে না।{' '}
              <a href={`${base}/export?type=template&${q}`}>এই শাখার টেমপ্লেট (CSV) নামান</a>
            </p>
            <form action={importPasted.bind(null, slug, ex.id, sec.id, sub.id)}>
              <textarea name="paste" rows={8} style={{ width: '100%', fontFamily: 'monospace' }} placeholder={`১\t${comps.map(() => '৫৫').join('\t')}\n২\t${comps.map(() => 'AB').join('\t')}`} required />
              <div className="actions"><SubmitButton>পেস্ট করা নম্বর সেভ করুন</SubmitButton></div>
            </form>
          </details>
        )}
        <p className="sm mute">মোট {bn(list.length)} জন শিক্ষার্থী · সেভ করার সাথে সাথে পুরো শ্রেণির ফল ও মেধাক্রম নতুন করে হিসাব হয়।</p>
      </main>
    </>
  );
}
