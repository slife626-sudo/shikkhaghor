import { publicMeta } from '@/lib/seo';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { SiteFrame } from '@/components/SiteFrame';
import { Icon, SitePageHero } from '@/components/SitePageHero';
import { activeClasses, getConfig } from '@/lib/config';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { classResults, type StudentResult } from '@/lib/results';
import { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return { title: 'ফলাফল' };
  return publicMeta(inst, slug, { path: '/results', title: 'ফলাফল', description: 'পরীক্ষা, শ্রেণি ও রোল দিয়ে প্রকাশিত ফলাফল দেখুন — ' + inst.name });
}

/** ওয়েবসাইটে ফলাফল খোঁজা — প্রকাশিত পরীক্ষা, শ্রেণি, শাখা আর রোল দিয়ে */
export default async function PublicResults({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ex?: string; c?: string; s?: string; roll?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended' || inst.site.showResults === false) notFound();
  const P = term(inst.type, inst.site).program;
  const [exs, allCls, secs] = await Promise.all([
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.published, true)), orderBy: desc(exams.createdAt), limit: 10 }),
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }),
    db.select({ id: sections.id, name: sections.name, classId: sections.classId }).from(sections).where(eq(sections.institutionId, inst.id)).orderBy(asc(sections.name)),
  ]);
  const cls = activeClasses(allCls, getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না

  let result: Awaited<ReturnType<typeof classResults>> | null = null;
  let found: StudentResult | undefined;
  let searched = false;
  const roll = Number(String(sp.roll ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))));
  if (sp.ex && sp.c && roll > 0 && exs.some((e) => e.id === sp.ex)) {
    searched = true;
    result = await classResults(inst.id, sp.ex, sp.c, sp.s || undefined);
    found = result?.results.find((r) => r.student.roll === roll);
  }
  const showMerit = getConfig(inst.site, inst.type).marksheet.merit;
  const multiSec = (cid: string) => secs.filter((s) => s.classId === cid).length > 1;
  const gpa = found?.gpa ?? null;
  const status = !found ? null : gpa == null ? { t: 'ফলাফল অসম্পূর্ণ', c: 'wait' } : found.fail ? { t: 'অকৃতকার্য', c: 'bad' } : { t: 'উত্তীর্ণ', c: 'ok' };

  return (
    <SiteFrame inst={inst} active="results">
      <SitePageHero inst={inst} crumb="ফলাফল" title="ফলাফল দেখুন" sub="পরীক্ষা, শ্রেণি ও রোল নম্বর দিয়ে প্রকাশিত ফলাফল খুঁজুন।" />
      <div className="ws-in sp-body">
        <div className={`sp-res${found ? " has-result" : ""}`}>
          <form className="sp-card sp-form" action={`${instBase(slug)}/results`}>
            <h2><i><Icon name="search" /></i>ফলাফল খুঁজুন</h2>
            {exs.length ? (
              <>
                <label className="sp-f">পরীক্ষা<select name="ex" defaultValue={sp.ex ?? exs[0].id}>{exs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                <label className="sp-f">{P}<select name="c" defaultValue={sp.c} required>
                  {!sp.c && <option value="">বাছাই করুন</option>}
                  {cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
                <div className="sp-two">
                  <label className="sp-f">শাখা<select name="s" defaultValue={sp.s ?? ''}>
                    <option value="">সব শাখা</option>
                    {cls.filter((c) => secs.some((s) => s.classId === c.id)).map((c) => (
                      <optgroup key={c.id} label={c.name}>{secs.filter((s) => s.classId === c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
                    ))}
                  </select></label>
                  <label className="sp-f">রোল নম্বর<input name="roll" inputMode="numeric" required defaultValue={sp.roll} placeholder="যেমন ১২" /></label>
                </div>
                <button className="ws-btn acc">ফলাফল দেখুন →</button>
                <p className="sp-note">একই {P}তে একাধিক শাখা থাকলে শাখা বাছাই করুন — না হলে একই রোলের অন্য শাখার ফল আসতে পারে।</p>
              </>
            ) : (
              <div className="sp-empty" style={{ padding: '18px 0' }}><Icon name="award" /><b>এখনো কোনো ফলাফল প্রকাশিত হয়নি</b>প্রকাশিত হলে এখানে খোঁজা যাবে।</div>
            )}
          </form>

          <div style={{ display: 'grid', gap: 16 }}>
            {searched && !found && (
              <div className="sp-alert" role="alert">
                <Icon name="alert" />
                <div><b>ফলাফল পাওয়া যায়নি।</b><br />{P}, শাখা ও রোল নম্বর আবার দেখুন।{sp.c && multiSec(sp.c) && !sp.s ? ' এই শ্রেণিতে একাধিক শাখা আছে — শাখা বাছাই করে আবার খুঁজুন।' : ''}</div>
              </div>
            )}

            {found && result && status && (
              <article className="sp-card sp-sheet" aria-label="ফলাফল">
                <div className="sp-sheet-head">
                  <div className="sp-av" aria-hidden="true">{found.student.name.trim()[0]}</div>
                  <div style={{ minWidth: 0 }}>
                    <h2>{found.student.name}</h2>
                    <div className="sp-meta">
                      <span>{result.exam.name}</span>
                      <span>{result.cls.name} · শাখা {found.section}</span>
                      <span>রোল {bn(found.student.roll)}</span>
                      {showMerit && found.merit && <span>মেধাক্রম {bn(found.merit)}</span>}
                    </div>
                    <span className={`sp-status ${status.c}`}>{status.t}</span>
                  </div>
                  <div className="sp-gpa">
                    <div className="sp-ring" style={{ ['--p' as string]: gpa == null ? 0 : Math.min(100, (gpa / 5) * 100), ['--ring' as string]: found.fail ? '#c8322f' : undefined }}>
                      <div><span><b>{gpa == null ? '—' : bn(gpa.toFixed(2))}</b><small>GPA{found.letter ? ` · ${found.letter}` : ''}</small></span></div>
                    </div>
                  </div>
                </div>
                <table className="sp-grades">
                  <thead><tr><th>বিষয়</th><th className="r">গ্রেড</th><th className="r">গ্রেড পয়েন্ট</th></tr></thead>
                  <tbody>
                    {found.detail.map((d) => (
                      <tr key={d.subjectId}>
                        <td>{result!.subs.find((x) => x.id === d.subjectId)?.name}</td>
                        <td className="r"><span className={`sp-g${d.letter == null ? ' na' : d.point === 0 ? ' f' : d.letter === 'A+' ? ' top' : ''}`}>{d.letter ?? '—'}</span></td>
                        <td className="r">{d.point == null ? '—' : bn(d.point.toFixed(2))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="sp-sheet-foot">
                  <span>বিস্তারিত নম্বর ও রিপোর্ট কার্ড <Link href={`${instBase(slug)}/portal`}>অভিভাবক পোর্টালে</Link> দেখা যাবে।</span>
                  <span className="sp-noprint"><PrintButton /></span>
                </div>
              </article>
            )}

            {!found && (
              <div className="sp-card sp-steps">
                <h3>কীভাবে ফলাফল দেখবেন</h3>
                <div className="sp-step"><em>১</em><div><b>পরীক্ষা বাছাই করুন</b><p>সর্বশেষ প্রকাশিত পরীক্ষা আগে থেকেই বাছাই করা থাকে।</p></div></div>
                <div className="sp-step"><em>২</em><div><b>{P} ও শাখা দিন</b><p>শিক্ষার্থী যে {P} ও শাখায় পড়ে সেটি বাছাই করুন।</p></div></div>
                <div className="sp-step"><em>৩</em><div><b>রোল নম্বর লিখে খুঁজুন</b><p>বাংলা বা ইংরেজি — যেকোনো অঙ্কে রোল লেখা যাবে।</p></div></div>
                <p className="sp-note" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                  মার্কশিট যাচাই করতে চাইলে মার্কশিটের QR কোড স্ক্যান করুন।
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </SiteFrame>
  );
}
