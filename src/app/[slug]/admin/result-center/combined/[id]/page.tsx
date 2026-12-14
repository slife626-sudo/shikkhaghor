import { and, asc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections, students } from '@/db/schema';
import { resultCombos, resultRecords, resultSettings, type SubjectDetail } from '@/db/schema-results';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { engineSettings, gpaText } from '@/lib/result-center';
import { combineClass, PROMOTION_LABEL, promotionOf, type Promotion } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { pastPlacements } from '@/lib/years';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'সম্মিলিত ফল' };

export default async function ComboResult({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ c?: string; s?: string; p?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const [combo] = await db.select().from(resultCombos).where(and(eq(resultCombos.id, id), eq(resultCombos.institutionId, inst.id)));
  if (!combo) notFound();
  const partIds = combo.parts.map((p) => p.examId);
  const exs = await db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), inArray(exams.id, partIds)), orderBy: asc(exams.createdAt) });
  if (exs.length !== partIds.length) notFound();
  // পুরোনো থেকে নতুন — শেষ পরীক্ষার নিয়মে চূড়ান্ত গ্রেড
  const ordered = exs.map((e) => ({ exam: e, weight: combo.parts.find((p) => p.examId === e.id)!.weight }));
  const last = ordered[ordered.length - 1].exam;
  const [settings] = await db.select().from(resultSettings).where(eq(resultSettings.examId, last.id));
  if (!settings) notFound();

  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  if (!cls.length) notFound();
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const secs = await db.query.sections.findMany({ where: eq(sections.classId, c.id), orderBy: asc(sections.name) });
  const sec = secs.find((x) => x.id === sp.s);
  // বছর বন্ধ হয়ে গেলে সেই বছরের শ্রেণি-শাখা-রোল (ইতিহাস থেকে)
  const past = await pastPlacements(inst.id, combo.yearId, { classId: c.id });
  const stu = past
    ? (past.size ? await db.select({ id: students.id, roll: students.roll, sectionId: students.sectionId, name: students.name }).from(students)
      .where(inArray(students.id, [...past.keys()])) : []).map((x) => ({ ...x, roll: past.get(x.id)!.roll, sectionId: past.get(x.id)!.sectionId }))
    : await db.select({ id: students.id, roll: students.roll, sectionId: students.sectionId, name: students.name }).from(students)
      .where(and(eq(students.institutionId, inst.id), eq(students.classId, c.id), eq(students.status, 'active')));
  const recs = stu.length ? await db.select({ e: resultRecords.examId, s: resultRecords.studentId, d: resultRecords.detail }).from(resultRecords)
    .where(and(inArray(resultRecords.examId, partIds), inArray(resultRecords.studentId, stu.map((x) => x.id)))) : [];
  const parts = ordered.map((o) => ({
    weight: o.weight,
    detail: new Map<string, SubjectDetail[]>(recs.filter((r) => r.e === o.exam.id).map((r) => [r.s, r.d])),
  }));
  const results = combineClass(parts, engineSettings(settings), stu);
  const info = new Map(stu.map((s) => [s.id, s]));
  const secName = new Map(secs.map((s) => [s.id, s.name]));
  const subjectNames = [...new Map(results.flatMap((r) => r.detail.map((d) => [d.subjectId, d.name] as const))).entries()];
  const filterP = (sp.p ?? '') as Promotion | '';
  const shown = results
    .filter((r) => !sec || r.sectionId === sec.id)
    .map((r) => ({ r, p: promotionOf(r, combo.promoteMaxFail) }))
    .filter((x) => !filterP || x.p === filterP)
    .sort((a, b) => (a.r.meritClass ?? 1e9) - (b.r.meritClass ?? 1e9) || a.r.roll - b.r.roll);
  const counts = results.filter((r) => !sec || r.sectionId === sec.id).reduce((m, r) => {
    const p = promotionOf(r, combo.promoteMaxFail); m[p] = (m[p] ?? 0) + 1; return m;
  }, {} as Record<Promotion, number>);
  const base = `${instBase(slug)}/admin/result-center/combined`;

  return (
    <>
      <PageHead title={combo.name} sub={`${c.name}${sec ? ` · শাখা ${sec.name}` : ''} · ${ordered.map((o) => `${o.exam.name} ${bn(o.weight)}%`).join(' + ')}`}>
        <Link className="btn" href={base}>← সম্মিলিত ফল</Link>
        <PrintButton />
      </PageHead>
      <main className="page">
        <form className="card row noprint" action={`${base}/${combo.id}`}>
          <label className="lb">শ্রেণি<AutoSubmitSelect name="c" defaultValue={c.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</AutoSubmitSelect></label>
          <label className="lb">শাখা<select name="s" defaultValue={sec?.id ?? ''}><option value="">সব শাখা</option>{secs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="lb">তালিকা<select name="p" defaultValue={filterP}><option value="">সবাই</option>{Object.entries(PROMOTION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button className="btn">দেখুন</button>
        </form>
        <div className="tiles">
          {(Object.keys(PROMOTION_LABEL) as Promotion[]).map((k) => (
            <div key={k} className={'tile' + (k === 'promoted' ? ' hi' : '')}><span>{PROMOTION_LABEL[k]}</span><b className={k === 'detained' ? 'bad' : k === 'incomplete' ? 'warn' : ''}>{bn(counts[k] ?? 0)} জন</b></div>
          ))}
        </div>
        <div className="card scroll">
          {shown.length ? (
            <table style={{ fontSize: 13 }}>
              <thead>
                <tr><th>মেধা</th><th>রোল</th><th>নাম</th>{subjectNames.map(([sid, n]) => <th key={sid}>{n}</th>)}<th className="r">মোট</th><th className="r">GPA</th><th>প্রমোশন</th></tr>
              </thead>
              <tbody>
                {shown.map(({ r, p }) => (
                  <tr key={r.studentId}>
                    <td>{r.meritClass ? bn(r.meritClass) : '—'}</td>
                    <td>{bn(r.roll)}{!sec && secs.length > 1 ? <small className="mute"> {secName.get(r.sectionId)}</small> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}><b>{info.get(r.studentId)?.name}</b></td>
                    {subjectNames.map(([sid]) => {
                      const d = r.detail.find((x) => x.subjectId === sid);
                      return <td key={sid} className={d?.passed === false ? 'bad' : ''}>{!d ? '—' : d.total == null ? <span className="warn">বাকি</span> : <>{bn(d.total)} <small className="mute">{d.letter}</small></>}</td>;
                    })}
                    <td className="r">{bn(r.total)}</td>
                    <td className="r"><b>{gpaText(r.gpa)}</b></td>
                    <td className={p === 'detained' ? 'bad' : p === 'incomplete' ? 'warn' : ''}>{PROMOTION_LABEL[p]}{r.failedCount ? ` (${bn(r.failedCount)} বিষয়ে ফেল)` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">কেউ নেই।</p>}
          <p className="sm mute">প্রতিটি বিষয়ের নম্বর = পরীক্ষাগুলোর শতাংশের ভারযুক্ত গড় × শেষ পরীক্ষার পূর্ণমান। এই তালিকা শুধু দেখার ও প্রিন্টের জন্য — শিক্ষার্থীকে পরের শ্রেণিতে তোলা আলাদাভাবে করতে হবে।</p>
        </div>
      </main>
    </>
  );
}
