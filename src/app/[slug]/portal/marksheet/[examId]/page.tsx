import { getConfig } from '@/lib/config';
import { and, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, guardians, sections } from '@/db/schema';
import { resultRecords, resultReviews, resultSettings } from '@/db/schema-results';
import { Marksheet } from '@/components/Marksheet';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, todayBD } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { verifyUrl } from '@/lib/result-center';
import { term } from '@/lib/terms';
import { isClosedYear, pastRolls } from '@/lib/years';
import { requestReview } from '../actions';

export const metadata = { title: 'মার্কশিট' };

const REVIEW = { pending: 'অপেক্ষমাণ', changed: 'নম্বর বদলেছে', unchanged: 'অপরিবর্তিত', rejected: 'বাতিল' } as const;

/** অভিভাবক পোর্টাল: ফলাফল কেন্দ্রের মার্কশিট (QR সহ) ও পুনঃনিরীক্ষণের আবেদন */
export default async function PortalMarksheet({ params, searchParams }: {
  params: Promise<{ slug: string; examId: string }>; searchParams: Promise<{ c?: string; ok?: string; e?: string }>;
}) {
  const { slug, examId } = await params;
  const sp = await searchParams;
  const { inst, kids } = await requireGuardian(slug);
  const kid = kids.find((k) => k.id === sp.c) ?? kids[0];
  const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id), eq(exams.published, true)) });
  if (!ex || !kid) notFound();
  const [s] = await db.select().from(resultSettings).where(eq(resultSettings.examId, ex.id));
  const [rec] = s?.status === 'published'
    ? await db.select().from(resultRecords).where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.studentId, kid.id)))
    : [];
  const back = `${instBase(slug)}/portal?c=${kid.id}`;
  if (!s || !rec) {
    return (
      <main className="page" style={{ margin: '0 auto' }}>
        <div className="row"><Link className="btn" href={back}>← পোর্টাল</Link></div>
        <p className="alert">এই পরীক্ষার বিস্তারিত মার্কশিট নেই। <Link href={`${instBase(slug)}/portal/result/${ex.id}?c=${kid.id}`}>রিপোর্ট কার্ড দেখুন</Link></p>
      </main>
    );
  }
  // উন্নীত হওয়ার পর পুরোনো বছরের মার্কশিটে সেই বছরের শ্রেণি, শাখা ও রোল; পুনঃনিরীক্ষণও বন্ধ
  const closed = await isClosedYear(inst.id, ex.yearId);
  const [was] = closed
    ? await db.select({ cls: classes.name, sec: sections.name }).from(sections).innerJoin(classes, eq(classes.id, sections.classId)).where(eq(sections.id, rec.sectionId))
    : [];
  const roll = closed ? (await pastRolls(inst.id, ex.yearId, [kid.id])).get(kid.id) ?? kid.roll : kid.roll;
  const [g, [{ n: outOf }], reviews, url] = await Promise.all([
    db.query.guardians.findFirst({ where: eq(guardians.id, kid.guardianId) }),
    db.select({ n: sql<number>`count(*) filter (where ${resultRecords.meritClass} is not null)`.mapWith(Number) }).from(resultRecords)
      .where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.classId, rec.classId))),
    db.select().from(resultReviews).where(and(eq(resultReviews.examId, ex.id), eq(resultReviews.studentId, kid.id))),
    verifyUrl(rec.verifyCode),
  ]);
  const open = !closed && Boolean(s.reviewUntil && todayBD() <= s.reviewUntil);
  const asked = new Set(reviews.map((r) => r.subjectId));
  const subName = new Map(rec.detail.map((d) => [d.subjectId, d.name]));

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="row noprint"><Link className="btn" href={back}>← পোর্টাল</Link><PrintButton /></div>
      {sp.ok && <p className="alert ok noprint">{bn(sp.ok)}টি বিষয়ের পুনঃনিরীক্ষণের আবেদন জমা হয়েছে।</p>}
      {sp.e && <p className="alert bad noprint">{sp.e}</p>}
      <Marksheet inst={inst} examName={ex.name} className={was?.cls ?? kid.class.name} section={was?.sec ?? kid.section.name}
        student={{ name: kid.name, roll, code: kid.code }} father={g?.name ?? ''} rec={rec} scale={s.scale}
        verifyUrl={url} headTitle={term(inst.type, inst.site).head} outOf={outOf} opt={getConfig(inst.site, inst.type).marksheet} />

      {reviews.length > 0 && (
        <div className="card noprint">
          <h2>পুনঃনিরীক্ষণের আবেদন</h2>
          <table style={{ fontSize: 14 }}>
            <thead><tr><th>বিষয়</th><th>অবস্থা</th><th className="r">আগে</th><th className="r">পরে</th><th>মন্তব্য</th></tr></thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td>{subName.get(r.subjectId)}</td><td>{REVIEW[r.status]}</td>
                  <td className="r">{r.oldTotal == null ? '—' : bn(r.oldTotal)}</td><td className="r">{r.newTotal == null ? '—' : bn(r.newTotal)}</td>
                  <td className="sm">{r.response}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <form className="card noprint" action={requestReview.bind(null, slug, ex.id, kid.id)}>
          <h2>পুনঃনিরীক্ষণের আবেদন</h2>
          <p className="sm mute">শেষ তারিখ {bnDate(s.reviewUntil)}। খাতা আবার দেখে নম্বর বাড়তে, কমতে বা একই থাকতে পারে। প্রতিটি বিষয়ে একবারই আবেদন করা যায়।</p>
          <div className="row" style={{ gap: 14 }}>
            {rec.detail.filter((d) => d.total != null).map((d) => (
              <label key={d.subjectId} className="sm">
                <input type="checkbox" name="sub" value={d.subjectId} disabled={asked.has(d.subjectId)} /> {d.name}{asked.has(d.subjectId) ? ' (আবেদন করা হয়েছে)' : ''}
              </label>
            ))}
          </div>
          <label className="lb" style={{ display: 'block', marginTop: 10 }}>কারণ (ঐচ্ছিক)<input name="reason" maxLength={500} /></label>
          <div className="actions"><SubmitButton>আবেদন জমা দিন</SubmitButton></div>
        </form>
      )}
    </main>
  );
}
