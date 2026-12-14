import { and, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { db } from '@/db';
import { classes, exams, institutions, sections, students } from '@/db/schema';
import { resultRecords, resultSettings } from '@/db/schema-results';
import { bn } from '@/lib/format';
import { pastRolls } from '@/lib/years';

export const metadata: Metadata = { title: 'মার্কশিট যাচাই', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * মার্কশিটের QR থেকে আসা পাতা — যেকোনো প্রতিষ্ঠানের, লগইন ছাড়া।
 * শুধু প্রকাশিত ফল, আর শুধু যতটুকু দরকার: নাম, প্রতিষ্ঠান, পরীক্ষা, শ্রেণি, রোল, GPA ও ফল (জন্মতারিখ, ফোন ইত্যাদি নয়)।
 */
export default async function Verify({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  const [row] = code.length === 10 ? await db
    .select({
      r: resultRecords, exam: exams.name, yearId: exams.yearId, published: exams.published, status: resultSettings.status,
      inst: institutions.name, instStatus: institutions.status, address: institutions.address,
      name: students.name, roll: students.roll, cls: classes.name, sec: sections.name,
    })
    .from(resultRecords)
    .innerJoin(exams, eq(exams.id, resultRecords.examId))
    .innerJoin(resultSettings, eq(resultSettings.examId, resultRecords.examId))
    .innerJoin(institutions, eq(institutions.id, resultRecords.institutionId))
    .innerJoin(students, eq(students.id, resultRecords.studentId))
    .innerJoin(classes, eq(classes.id, resultRecords.classId))
    .innerJoin(sections, eq(sections.id, resultRecords.sectionId))
    .where(and(eq(resultRecords.verifyCode, code)))
    .limit(1) : [];
  const ok = row && row.published && row.status === 'published' && row.instStatus !== 'suspended';
  // উন্নীতকরণের পর পুরোনো বছরের মার্কশিটে সেই বছরের রোল
  const roll = ok ? (await pastRolls(row.r.institutionId, row.yearId, [row.r.studentId])).get(row.r.studentId) ?? row.roll : 0;

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '48px 20px' }}>
      <h1 style={{ fontSize: 30 }}>মার্কশিট যাচাই</h1>
      {ok ? (
        <div className="card">
          <p className="alert ok" style={{ marginTop: 0 }}>✓ এই মার্কশিট আসল — প্রতিষ্ঠানের রেকর্ডের সাথে মিলেছে।</p>
          <table style={{ fontSize: 16 }}>
            <tbody>
              <tr><td>প্রতিষ্ঠান</td><td><b>{row.inst}</b>{row.address ? <><br /><small className="mute">{row.address}</small></> : null}</td></tr>
              <tr><td>পরীক্ষা</td><td><b>{row.exam}</b></td></tr>
              <tr><td>শিক্ষার্থী</td><td><b>{row.name}</b></td></tr>
              <tr><td>শ্রেণি</td><td>{row.cls} · {row.sec} · রোল {bn(roll)}</td></tr>
              <tr><td>মোট নম্বর</td><td>{bn(row.r.total)} / {bn(row.r.fullTotal)}</td></tr>
              <tr><td>GPA</td><td><b>{row.r.gpa == null ? '—' : row.r.gpa.toFixed(2)}</b> {row.r.letter ?? ''}</td></tr>
              <tr><td>ফল</td><td><b>{row.r.status === 'passed' ? 'উত্তীর্ণ' : row.r.status === 'failed' ? 'অকৃতকার্য' : 'অসম্পূর্ণ'}</b></td></tr>
              <tr><td>যাচাই কোড</td><td style={{ fontFamily: 'monospace' }}>{code}</td></tr>
            </tbody>
          </table>
          <p className="sm mute">মার্কশিটের নম্বর এই তথ্যের সাথে না মিললে কাগজটি বদলানো হয়ে থাকতে পারে। পুনঃনিরীক্ষণে নম্বর বদলালে এখানে সর্বশেষ ফল দেখায়।</p>
        </div>
      ) : (
        <p className="alert bad">এই কোডে কোনো প্রকাশিত ফল পাওয়া যায়নি। কোডটা আবার দেখুন, অথবা প্রতিষ্ঠানের সাথে যোগাযোগ করুন।</p>
      )}
      <form action="/v" method="get" style={{ marginTop: 20 }} className="row">
        <label className="lb">অন্য কোড যাচাই<input name="code" placeholder="যেমন K7P2QX9MRT" maxLength={12} /></label>
        <button className="btn">যাচাই</button>
      </form>
    </main>
  );
}
