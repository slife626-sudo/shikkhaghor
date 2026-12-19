import 'server-only';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, exams, memberships, sections, subjects, teacherAssignments } from '@/db/schema';
import { qpItems, qpPapers, type PaperStatus } from '@/db/schema-questions';
import { getConfig } from './config';
import type { Ctx } from './tenant';
import { UserError } from './users';

/**
 * শিক্ষক কোন কোন বিষয়ের প্রশ্ন লিখতে পারবেন: যে বিষয় তাঁকে বরাদ্দ, আর যে শাখার শ্রেণি শিক্ষক সেই শ্রেণির সব বিষয়।
 * অ্যাডমিন — সব (null)।
 */
export async function allowedSubjects(ctx: Ctx): Promise<Set<string> | null> {
  if (ctx.role === 'admin') return null;
  const [m] = await db.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.userId, ctx.session.uid), eq(memberships.institutionId, ctx.inst.id)));
  if (!m) return new Set();
  const rows = await db.select({ sub: teacherAssignments.subjectId, ct: teacherAssignments.isClassTeacher, classId: sections.classId })
    .from(teacherAssignments).innerJoin(sections, eq(sections.id, teacherAssignments.sectionId))
    .where(eq(teacherAssignments.membershipId, m.id));
  const out = new Set(rows.map((r) => r.sub).filter((x): x is string => Boolean(x)));
  const ctClasses = [...new Set(rows.filter((r) => r.ct).map((r) => r.classId))];
  if (ctClasses.length) {
    (await db.select({ id: subjects.id }).from(subjects).where(inArray(subjects.classId, ctClasses))).forEach((s) => out.add(s.id));
  }
  return out;
}

export type SubjectOpt = { id: string; name: string; classId: string; className: string; fullMarks: number };

/** বাছাইয়ের জন্য বিষয়ের তালিকা (শ্রেণি ক্রমে, নিষ্ক্রিয় শ্রেণি বাদ, শিক্ষকের নিজের বিষয়গুলো) */
export async function subjectOptions(ctx: Ctx, allowed: Set<string> | null): Promise<SubjectOpt[]> {
  const off = new Set(getConfig(ctx.inst.site, ctx.inst.type).inactiveClasses);
  const rows = await db.select({ id: subjects.id, name: subjects.name, classId: classes.id, className: classes.name, fullMarks: subjects.fullMarks })
    .from(subjects).innerJoin(classes, eq(classes.id, subjects.classId))
    .where(eq(subjects.institutionId, ctx.inst.id)).orderBy(asc(classes.sortOrder), asc(subjects.sortOrder), asc(subjects.name));
  return rows.filter((r) => !off.has(r.classId) && (!allowed || allowed.has(r.id)));
}

export function assertSubject(allowed: Set<string> | null, subjectId: string) {
  if (allowed && !allowed.has(subjectId)) throw new UserError('এই বিষয়ের প্রশ্ন লেখার অনুমতি নেই — অ্যাডমিন শিক্ষক বরাদ্দ থেকে বিষয় দিতে পারবেন');
}

export type Paper = typeof qpPapers.$inferSelect;
export type Item = typeof qpItems.$inferSelect;

/** গোপনীয়তা: প্রশ্নপত্র দেখতে পারেন শুধু অ্যাডমিন আর যিনি তৈরি করেছেন */
export const canSee = (ctx: Ctx, p: Paper) => ctx.role === 'admin' || p.createdBy === ctx.session.uid;
/** অ্যাডমিন: চূড়ান্ত না হওয়া পর্যন্ত; শিক্ষক: শুধু খসড়া অবস্থায় */
export const canEdit = (ctx: Ctx, p: Paper) =>
  ctx.role === 'admin' ? p.status !== 'final' : p.createdBy === ctx.session.uid && p.status === 'draft';

export const STATUS_LABEL: Record<PaperStatus, string> = { draft: 'খসড়া', submitted: 'জমা দেওয়া — অনুমোদনের অপেক্ষায়', final: 'চূড়ান্ত (লক)' };

/** প্রশ্নপত্র ও তার প্রশ্ন — দেখার অনুমতি না থাকলে 404 */
export async function loadPaper(ctx: Ctx, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [p] = await db.select().from(qpPapers).where(and(eq(qpPapers.id, id), eq(qpPapers.institutionId, ctx.inst.id)));
  if (!p || !canSee(ctx, p)) notFound();
  const [items, [meta]] = await Promise.all([
    db.select().from(qpItems).where(eq(qpItems.paperId, p.id)).orderBy(asc(qpItems.sort)),
    db.select({ cls: classes.name, sub: subjects.name }).from(subjects).innerJoin(classes, eq(classes.id, subjects.classId)).where(eq(subjects.id, p.subjectId)),
  ]);
  const exam = p.examId ? (await db.select({ name: exams.name, start: exams.startDate }).from(exams).where(eq(exams.id, p.examId)))[0] : undefined;
  return { p, items, cls: meta?.cls ?? '', sub: meta?.sub ?? '', exam };
}

/** কাজের জন্য প্রশ্নপত্র — সম্পাদনার অনুমতি না থাকলে ত্রুটি */
export async function editablePaper(ctx: Ctx, id: string) {
  const [p] = await db.select().from(qpPapers).where(and(eq(qpPapers.id, id), eq(qpPapers.institutionId, ctx.inst.id)));
  if (!p || !canSee(ctx, p)) throw new UserError('প্রশ্নপত্র পাওয়া যায়নি');
  if (!canEdit(ctx, p)) throw new UserError(p.status === 'final' ? 'প্রশ্নপত্র চূড়ান্ত — বদলাতে আগে অ্যাডমিন লক খুলবেন' : 'জমা দেওয়ার পর বদলানো যায় না — দরকার হলে "ফিরিয়ে নিন"');
  return p;
}
