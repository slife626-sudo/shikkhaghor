import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, sections, students, subjects } from '@/db/schema';
import { resultRecords, resultReviews } from '@/db/schema-results';
import { PageHead } from '@/components/PageHead';
import { ResultNav } from '@/components/ResultNav';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, isoDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getSettings } from '@/lib/result-center';
import { requireMember } from '@/lib/tenant';
import { resolveReview } from '../../actions';

export const metadata = { title: 'পুনঃনিরীক্ষণ — ফলাফল কেন্দ্র' };

const STATUS = { pending: 'অপেক্ষমাণ', changed: 'নম্বর বদলেছে', unchanged: 'অপরিবর্তিত', rejected: 'বাতিল' } as const;

export default async function Reviews({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id)) });
  if (!ex) notFound();
  const s = await getSettings(inst.id, ex.id);
  if (!s) notFound();
  const base = `${instBase(slug)}/admin/result-center/${ex.id}`;
  const rows = await db.select({ rv: resultReviews, st: students, sub: subjects.name, cls: classes.name, sec: sections.name, rec: resultRecords })
    .from(resultReviews)
    .innerJoin(students, eq(students.id, resultReviews.studentId))
    .innerJoin(subjects, eq(subjects.id, resultReviews.subjectId))
    .innerJoin(classes, eq(classes.id, students.classId))
    .innerJoin(sections, eq(sections.id, students.sectionId))
    .leftJoin(resultRecords, and(eq(resultRecords.examId, resultReviews.examId), eq(resultRecords.studentId, resultReviews.studentId)))
    .where(and(eq(resultReviews.examId, ex.id), eq(resultReviews.institutionId, inst.id)))
    .orderBy(desc(resultReviews.createdAt));
  const pending = rows.filter((r) => r.rv.status === 'pending');
  const done = rows.filter((r) => r.rv.status !== 'pending');

  return (
    <>
      <PageHead title={`পুনঃনিরীক্ষণ — ${ex.name}`} sub={s.reviewUntil ? `আবেদনের শেষ তারিখ ${bnDate(s.reviewUntil)}` : 'আবেদনের শেষ তারিখ দেওয়া নেই — অভিভাবকেরা আবেদন করতে পারবেন না'}>
        <Link className="btn" href={`${base}/settings`}>শেষ তারিখ বদলান</Link>
      </PageHead>
      <main className="page">
        <ResultNav base={base} active="/reviews" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <p className="sm mute">
          অভিভাবক পোর্টালের "মার্কশিট" পাতা থেকে আবেদন আসে (ফল প্রকাশের পর, শেষ তারিখ পর্যন্ত)। নম্বর বদলালে ফল ও মেধাক্রম নিজে থেকে নতুন করে হিসাব হয়,
          আর পুরোনো ও নতুন নম্বর অডিটে থাকে।
        </p>

        <h2>অপেক্ষমাণ ({bn(pending.length)})</h2>
        {pending.map(({ rv, st, sub, cls, sec, rec }) => {
          const d = rec?.detail.find((x) => x.subjectId === rv.subjectId);
          return (
            <form key={rv.id} className="card" action={resolveReview.bind(null, slug, ex.id, rv.id)}>
              <div className="hd">
                <h2 style={{ margin: 0 }}>{st.name} — {sub}</h2>
                <span className="chip">{bnDate(isoDate(rv.createdAt))}</span>
              </div>
              <p className="sm" style={{ marginTop: 4 }}>{cls} · {sec} · রোল {bn(st.roll)} · এখন: <b>{d?.total == null ? '—' : bn(d.total)}</b> {d?.letter ?? ''}</p>
              {rv.reason && <p className="sm">আবেদনের কারণ: {rv.reason}</p>}
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label className="lb">সিদ্ধান্ত
                  <select name="decision" defaultValue="unchanged">
                    <option value="unchanged">অপরিবর্তিত</option>
                    <option value="changed">নম্বর বদলেছে</option>
                    <option value="rejected">আবেদন বাতিল</option>
                  </select>
                </label>
                {(d?.components ?? []).map((c) => (
                  <label key={c.key} className="lb" style={{ width: 130 }}>{c.label} (নতুন, পূর্ণমান {bn(c.full)})
                    <input name={`c_${c.key}`} inputMode="decimal" placeholder={c.absent ? 'AB' : String(c.marks ?? '')} />
                  </label>
                ))}
                <label className="lb" style={{ flex: 1, minWidth: 200 }}>মন্তব্য (অভিভাবক দেখবেন)<input name="response" maxLength={500} /></label>
                <SubmitButton>নিষ্পত্তি করুন</SubmitButton>
              </div>
              <p className="sm mute" style={{ marginBottom: 0 }}>"নম্বর বদলেছে" বাছলে শুধু যে অংশের নম্বর বদলাবে সেটা লিখুন; ফাঁকা ঘরের নম্বর আগের মতো থাকবে।</p>
            </form>
          );
        })}
        {!pending.length && <p className="empty">কোনো অপেক্ষমাণ আবেদন নেই।</p>}

        {done.length > 0 && (
          <div className="card scroll">
            <h2>নিষ্পত্তি হয়েছে</h2>
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>শিক্ষার্থী</th><th>বিষয়</th><th>সিদ্ধান্ত</th><th className="r">আগে</th><th className="r">পরে</th><th>মন্তব্য</th></tr></thead>
              <tbody>
                {done.map(({ rv, st, sub }) => (
                  <tr key={rv.id}>
                    <td>{st.name} <small className="mute">রোল {bn(st.roll)}</small></td><td>{sub}</td><td>{STATUS[rv.status]}</td>
                    <td className="r">{rv.oldTotal == null ? '—' : bn(rv.oldTotal)}</td><td className="r">{rv.newTotal == null ? '—' : bn(rv.newTotal)}</td>
                    <td className="sm">{rv.response}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
