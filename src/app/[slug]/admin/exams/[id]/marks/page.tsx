import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { exams, marks, students, subjects } from '@/db/schema';
import { MarksSheet } from '@/components/MarksSheet';
import { PageHead } from '@/components/PageHead';
import { allowedSections } from '@/lib/attendance';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { canMark, markPermissions } from '@/lib/permissions';
import { requireMember } from '@/lib/tenant';
import { saveMarks } from '../../actions';
import { CLOSED_YEAR_TEXT, isClosedYear } from '@/lib/years';

export const metadata = { title: 'নম্বর এন্ট্রি' };

export default async function MarksPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ s?: string; sub?: string; ok?: string; e?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, id), eq(exams.institutionId, ctx.inst.id)) });
  if (!ex) notFound();
  const base = `${instBase(slug)}/admin/exams`;
  // উন্নীতকরণের পর আগের বছরের পরীক্ষা — এখনকার শিক্ষার্থী দেখালে ভুল হতো
  if (await isClosedYear(ctx.inst.id, ex.yearId)) {
    return (<><PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} /><main className="page"><p className="alert">{CLOSED_YEAR_TEXT}</p></main></>);
  }

  const perm = await markPermissions(ctx);
  const secs = await allowedSections(ctx);
  const allSubs = await db.query.subjects.findMany({ where: eq(subjects.institutionId, ctx.inst.id), orderBy: asc(subjects.sortOrder) });
  // প্রতিটি শাখার জন্য এই ব্যক্তির অনুমোদিত বিষয়
  const options = secs
    .map((s) => ({ ...s, subs: allSubs.filter((x) => x.classId === s.classId && canMark(perm, s.id, x.id)) }))
    .filter((s) => s.subs.length);

  if (!options.length) {
    return (<><PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} /><main className="page"><p className="alert">আপনাকে কোনো বিষয় বরাদ্দ করা হয়নি। অ্যাডমিন "একাডেমিক সেটআপ" থেকে বিষয় বরাদ্দ করলে এখানে দেখাবে।</p></main></>);
  }
  const sec = options.find((o) => o.id === sp.s) ?? options[0];
  const sub = sec.subs.find((x) => x.id === sp.sub) ?? sec.subs[0];

  const list = await db.query.students.findMany({
    where: and(eq(students.sectionId, sec.id), eq(students.status, 'active')), orderBy: asc(students.roll),
  });
  const mk = list.length
    ? await db.select().from(marks).where(and(eq(marks.examId, ex.id), eq(marks.subjectId, sub.id), inArray(marks.studentId, list.map((s) => s.id))))
    : [];
  const m = new Map(mk.map((x) => [x.studentId, x.marks]));

  return (
    <>
      <PageHead title={`নম্বর এন্ট্রি — ${ex.name}`} sub={`${sec.label} · ${sub.name}`}>
        <Link className="btn" href={base}>← পরীক্ষাসমূহ</Link>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{bn(sp.ok)} জনের নম্বর সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {ex.published && <p className="alert">এই পরীক্ষার ফলাফল প্রকাশিত — নম্বর বদলাতে আগে অ্যাডমিন প্রকাশ বাতিল করবেন।</p>}
        <form className="card row" action={`${base}/${ex.id}/marks`}>
          <label className="lb">শ্রেণি ও শাখা
            <select name="s" defaultValue={sec.id}>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </label>
          <label className="lb">বিষয়
            <select name="sub" defaultValue={sub.id}>{sec.subs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
          <button className="btn">দেখুন</button>
        </form>
        <p className="sm mute" style={{ margin: 0 }}>শাখা বদলালে আগে "দেখুন" চাপুন, তারপর সেই শাখার বিষয় বাছাই করুন।</p>
        <div className="card">
          {list.length ? (
            <MarksSheet key={sec.id + sub.id} action={saveMarks.bind(null, slug, ex.id, sec.id, sub.id)} fullMarks={sub.fullMarks} locked={ex.published}
              rows={list.map((s) => ({ id: s.id, roll: s.roll, name: s.name, marks: m.get(s.id) ?? null }))} />
          ) : <p className="empty">এই শাখায় কোনো শিক্ষার্থী নেই।</p>}
        </div>
      </main>
    </>
  );
}
