import { and, asc, desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections } from '@/db/schema';
import { SiteFrame } from '@/components/SiteFrame';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { classResults } from '@/lib/results';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';

export const metadata: Metadata = { title: 'ফলাফল' };

/** ওয়েবসাইটে ফলাফল খোঁজা — প্রকাশিত পরীক্ষা, শ্রেণি, শাখা আর রোল দিয়ে */
export default async function PublicResults({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ex?: string; c?: string; s?: string; roll?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended' || inst.site.showResults === false) notFound();
  const P = term(inst.type).program;
  const [exs, cls, secs] = await Promise.all([
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.published, true)), orderBy: desc(exams.createdAt), limit: 10 }),
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }),
    db.select({ id: sections.id, name: sections.name, classId: sections.classId }).from(sections).where(eq(sections.institutionId, inst.id)).orderBy(asc(sections.name)),
  ]);

  let result: Awaited<ReturnType<typeof classResults>> | null = null;
  let found: NonNullable<typeof result>['results'][number] | undefined;
  let searched = false;
  const roll = Number(String(sp.roll ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))));
  if (sp.ex && sp.c && roll > 0 && exs.some((e) => e.id === sp.ex)) {
    searched = true;
    result = await classResults(inst.id, sp.ex, sp.c, sp.s || undefined);
    found = result?.results.find((r) => r.student.roll === roll);
  }

  return (
    <SiteFrame inst={inst} active="results">
      <main className="g2" style={{ padding: 'clamp(28px,4vw,56px) max(5vw,16px)' }}>
        <form className="card" action={`${instBase(slug)}/results`}>
          <h1 style={{ fontSize: 32 }}>ফলাফল দেখুন</h1>
          {exs.length ? (
            <div className="fg" style={{ gridTemplateColumns: '1fr' }}>
              <label>পরীক্ষা<select name="ex" defaultValue={sp.ex}>{exs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
              <label>{P}<select name="c" defaultValue={sp.c}>{cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>শাখা<select name="s" defaultValue={sp.s}><option value="">—</option>{secs.map((s) => <option key={s.id} value={s.id}>{cls.find((c) => c.id === s.classId)?.name} · {s.name}</option>)}</select></label>
              <label>রোল নম্বর<input name="roll" inputMode="numeric" required defaultValue={sp.roll} /></label>
              <button className="btn p">ফলাফল দেখুন</button>
            </div>
          ) : <p className="mute">এখনো কোনো ফলাফল প্রকাশিত হয়নি।</p>}
        </form>
        <div>
          {searched && !found && <p className="alert bad">এই তথ্যে কোনো ফলাফল পাওয়া যায়নি। শ্রেণি, শাখা ও রোল আবার দেখুন — একাধিক শাখা থাকলে শাখা অবশ্যই বাছাই করুন।</p>}
          {found && result && (
            <div className="card">
              <h2 style={{ margin: 0 }}>{found.student.name}</h2>
              <p className="mute">{result.cls.name} · শাখা {found.section} · রোল {bn(found.student.roll)} · {result.exam.name}</p>
              <table><thead><tr><th>বিষয়</th><th className="r">গ্রেড</th></tr></thead><tbody>
                {found.detail.map((d) => <tr key={d.subjectId}><td>{result!.subs.find((x) => x.id === d.subjectId)?.name}</td><td className="r">{d.letter ?? '—'}</td></tr>)}
              </tbody></table>
              <p style={{ fontSize: 20 }}>
                {found.gpa == null ? 'ফলাফল অসম্পূর্ণ' : <>GPA <b>{found.gpa.toFixed(2)}</b> · {found.fail ? 'অকৃতকার্য' : 'উত্তীর্ণ'}</>}
              </p>
              <p className="sm mute">বিস্তারিত নম্বর ও রিপোর্ট কার্ড অভিভাবক পোর্টালে দেখা যাবে।</p>
            </div>
          )}
        </div>
      </main>
    </SiteFrame>
  );
}
