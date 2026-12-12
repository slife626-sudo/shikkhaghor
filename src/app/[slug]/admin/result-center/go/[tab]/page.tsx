import { and, desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { resultSettings } from '@/db/schema-results';
import { instBase } from '@/lib/paths';
import { getCurrentYear, requireMember } from '@/lib/tenant';

const TABS = ['entry', 'tabulation', 'marksheets', 'analytics', 'settings', 'optional', 'reviews'];

/**
 * মেনুর ছোট লিংক (নম্বর এন্ট্রি, টেবুলেশন, মার্কশিট) → চলতি শিক্ষাবর্ষে ফলাফল কেন্দ্রে চালু
 * সবশেষ পরীক্ষার সেই পাতায়। কোনো পরীক্ষা চালু না থাকলে ফলাফল কেন্দ্রের তালিকায়।
 */
export default async function GoToTab({ params }: { params: Promise<{ slug: string; tab: string }> }) {
  const { slug, tab } = await params;
  const { inst } = await requireMember(slug, ['admin', 'teacher']);
  const base = `${instBase(slug)}/admin/result-center`;
  const year = await getCurrentYear(inst.id);
  const [ex] = year ? await db.select({ id: exams.id }).from(exams)
    .innerJoin(resultSettings, eq(resultSettings.examId, exams.id))
    .where(and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)))
    .orderBy(desc(exams.createdAt)).limit(1) : [];
  if (!ex) redirect(`${base}?e=${encodeURIComponent('আগে কোনো পরীক্ষায় "ফলাফল কেন্দ্র চালু করুন" চাপুন — তারপর এই পাতা খুলবে')}`);
  redirect(`${base}/${ex.id}/${TABS.includes(tab) ? tab : ''}`);
}
