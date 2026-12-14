'use server';
import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { resultRecords, resultReviews, resultSettings } from '@/db/schema-results';
import { todayBD } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { errorText, UserError } from '@/lib/users';
import { isClosedYear } from '@/lib/years';

/** অভিভাবকের পুনঃনিরীক্ষণের আবেদন — প্রকাশিত ফলে, শেষ তারিখ পর্যন্ত, নিজের সন্তানের বিষয়ে */
export async function requestReview(slug: string, examId: string, studentId: string, fd: FormData) {
  const { inst, kids, session } = await requireGuardian(slug);
  let ok = '', error = '';
  try {
    const kid = kids.find((k) => k.id === studentId);
    if (!kid) throw new UserError('শিক্ষার্থী পাওয়া যায়নি');
    const ex = await db.query.exams.findFirst({ where: and(eq(exams.id, examId), eq(exams.institutionId, inst.id), eq(exams.published, true)) });
    const [s] = ex ? await db.select().from(resultSettings).where(eq(resultSettings.examId, ex.id)) : [];
    if (!ex || !s || s.status !== 'published') throw new UserError('এই পরীক্ষার ফল প্রকাশিত নয়');
    if (!s.reviewUntil || todayBD() > s.reviewUntil) throw new UserError('পুনঃনিরীক্ষণের আবেদনের সময় নেই');
    if (await isClosedYear(inst.id, ex.yearId)) throw new UserError('পুনঃনিরীক্ষণের আবেদনের সময় নেই');
    const [rec] = await db.select().from(resultRecords).where(and(eq(resultRecords.examId, ex.id), eq(resultRecords.studentId, kid.id)));
    const allowed = new Set(rec?.detail.filter((d) => d.total != null).map((d) => d.subjectId) ?? []);
    const chosen = fd.getAll('sub').map(String).filter((x) => allowed.has(x));
    if (!chosen.length) throw new UserError('অন্তত একটা বিষয় বাছুন');
    const reason = String(fd.get('reason') ?? '').trim().slice(0, 500);
    const already = await db.select({ sub: resultReviews.subjectId }).from(resultReviews).where(and(
      eq(resultReviews.examId, ex.id), eq(resultReviews.studentId, kid.id), inArray(resultReviews.subjectId, chosen),
    ));
    const done = new Set(already.map((a) => a.sub));
    const fresh = chosen.filter((x) => !done.has(x));
    if (!fresh.length) throw new UserError('এই বিষয়গুলোর আবেদন আগেই করা হয়েছে');
    await db.insert(resultReviews).values(fresh.map((subjectId) => ({
      institutionId: inst.id, examId: ex.id, studentId: kid.id, subjectId, requestedBy: session.uid, reason,
    })));
    ok = String(fresh.length);
  } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/portal/marksheet/${examId}?c=${studentId}&` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));
}
