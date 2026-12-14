import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections, students } from '@/db/schema';
import { resultRecords } from '@/db/schema-results';
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { ResultNav } from '@/components/ResultNav';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getSettings, gpaText, loadSubjects, RECORD_LABEL, STATUS_LABEL } from '@/lib/result-center';
import { requireMember } from '@/lib/tenant';
import { rollSql } from '@/lib/years';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'টেবুলেশন — ফলাফল কেন্দ্র' };

const VIEWS = { all: 'পুরো টেবুলেশন', merit: 'মেধা তালিকা', failed: 'অকৃতকার্যদের তালিকা', incomplete: 'নম্বর অসম্পূর্ণ' } as const;

export default async function Tabulation({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string; s?: string; v?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const settings = await getSettings(inst.id, ex.id);
  if (!settings) notFound();
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  if (!cls.length) notFound();
  const c = cls.find((x) => x.id === sp.c) ?? cls[0];
  const secs = await db.query.sections.findMany({ where: eq(sections.classId, c.id), orderBy: asc(sections.name) });
  const sec = secs.find((x) => x.id === sp.s);
  const view = (sp.v && sp.v in VIEWS ? sp.v : 'all') as keyof typeof VIEWS;
  const subs = await loadSubjects(inst.id, ex.id, c.id);

  const R = await rollSql(inst.id, ex.yearId); // বন্ধ বছরে সেই বছরের রোল
  const rows = await db.select({ r: resultRecords, name: students.name, roll: R, code: students.code, sec: sections.name })
    .from(resultRecords)
    .innerJoin(students, eq(students.id, resultRecords.studentId))
    .innerJoin(sections, eq(sections.id, resultRecords.sectionId))
    .where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.classId, c.id), sec ? eq(resultRecords.sectionId, sec.id) : undefined));
  const meritOf = (r: typeof resultRecords.$inferSelect) => (sec ? r.meritSection : r.meritClass);
  const shown = rows
    .filter(({ r }) => view === 'all' || (view === 'merit' ? r.status === 'passed' : r.status === view))
    .sort((a, b) => (meritOf(a.r) ?? 1e9) - (meritOf(b.r) ?? 1e9) || a.roll - b.roll);
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  const q = `c=${c.id}${sec ? `&s=${sec.id}` : ''}`;

  return (
    <>
      <PageHead title={`${VIEWS[view]} — ${ex.name}`} sub={`${c.name}${sec ? ` · শাখা ${sec.name}` : ''} · ${STATUS_LABEL[settings.status]}`}>
        <a className="btn" href={`${base}/export?type=tabulation&${q}`}>Excel (CSV)</a>
        <PrintButton />
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="/tabulation" admin={role === 'admin'} />
        <form className="card row noprint" action={`${base}/tabulation`}>
          <label className="lb">শ্রেণি<AutoSubmitSelect name="c" defaultValue={c.id}>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</AutoSubmitSelect></label>
          <label className="lb">শাখা<select name="s" defaultValue={sec?.id ?? ''}><option value="">সব শাখা</option>{secs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="lb">তালিকা<select name="v" defaultValue={view}>{Object.entries(VIEWS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button className="btn">দেখুন</button>
        </form>
        {settings.status !== 'published' && settings.status !== 'approved' && <p className="alert noprint">এখনো অনুমোদিত হয়নি — নম্বর বদলালে এই তালিকাও বদলাবে।</p>}

        <div className="card scroll">
          {shown.length ? (
            <table style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th>মেধা</th><th>রোল</th><th>নাম</th>
                  {subs.map((s) => <th key={s.subjectId}>{s.name}{s.kind === 'optional' ? ' (৪র্থ)' : s.kind === 'non_gpa' ? ' *' : ''}</th>)}
                  <th className="r">মোট</th><th className="r">GPA</th><th className="r">৪র্থ ছাড়া</th><th>গ্রেড</th><th>ফল</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ r, name, roll, sec: sn }) => (
                  <tr key={r.studentId}>
                    <td>{meritOf(r) ? bn(meritOf(r)!) : '—'}</td>
                    <td>{bn(roll)}{!sec && secs.length > 1 ? <small className="mute"> {sn}</small> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}><b>{name}</b></td>
                    {subs.map((s) => {
                      const d = r.detail.find((x) => x.subjectId === s.subjectId);
                      if (!d) return <td key={s.subjectId} className="mute">—</td>;
                      return (
                        <td key={s.subjectId} className={d.passed === false ? 'bad' : ''} style={{ whiteSpace: 'nowrap' }}>
                          {d.total == null ? <span className="warn">বাকি</span> : d.absent ? 'AB' : bn(d.total)}
                          {d.letter && <small className="mute"> {d.letter}</small>}
                          {d.grace > 0 && <small title="গ্রেস নম্বর"> +{bn(d.grace)}গ্রে</small>}
                          {d.components.length > 1 && d.total != null && (
                            <><br /><small className="mute">{d.components.map((k) => (k.absent ? 'AB' : bn(k.marks ?? '—'))).join('+')}</small></>
                          )}
                        </td>
                      );
                    })}
                    <td className="r">{bn(r.total)}</td>
                    <td className="r"><b className={r.status === 'failed' ? 'bad' : ''}>{gpaText(r.gpa)}</b></td>
                    <td className="r">{gpaText(r.gpaPlain)}</td>
                    <td>{r.letter ?? '—'}</td>
                    <td className={r.status === 'failed' ? 'bad' : r.status === 'incomplete' ? 'warn' : ''}>
                      {RECORD_LABEL[r.status]}{r.status === 'failed' ? ` (${bn(r.failedCount)})` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">এই তালিকায় কেউ নেই।</p>}
          <p className="sm mute">* GPA-বহির্ভূত বিষয় · "গ্রে" = গ্রেস নম্বর · অংশের নম্বর নিচে ছোট করে · মেধাক্রম {sec ? 'শাখায়' : 'পুরো শ্রেণিতে'} (সমান GPA ও মোট নম্বরে একই স্থান)</p>
        </div>
        <p className="noprint"><Link href={`${base}/marksheets?${q}`}>এই তালিকার মার্কশিট প্রিন্ট করুন →</Link></p>
      </main>
    </>
  );
}
