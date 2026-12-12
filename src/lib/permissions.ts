import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { memberships, teacherAssignments } from '@/db/schema';
import type { Ctx } from './tenant';

/**
 * শিক্ষক কোন শাখার কোন বিষয়ে নম্বর দিতে পারবেন।
 * অ্যাডমিন — সব (null ফেরত দেয়)। শিক্ষক — বরাদ্দ করা বিষয়, আর যে শাখার শ্রেণি শিক্ষক সেই শাখার সব বিষয়।
 */
export async function markPermissions(ctx: Ctx) {
  if (ctx.role === 'admin') return null;
  const m = await db.query.memberships.findFirst({
    where: and(eq(memberships.userId, ctx.session.uid), eq(memberships.institutionId, ctx.inst.id)),
  });
  if (!m) return { pairs: new Set<string>(), classTeacherOf: new Set<string>() };
  const rows = await db.query.teacherAssignments.findMany({ where: eq(teacherAssignments.membershipId, m.id) });
  return {
    pairs: new Set(rows.filter((r) => r.subjectId).map((r) => `${r.sectionId}|${r.subjectId}`)),
    classTeacherOf: new Set(rows.filter((r) => r.isClassTeacher).map((r) => r.sectionId)),
  };
}

export function canMark(p: Awaited<ReturnType<typeof markPermissions>>, sectionId: string, subjectId: string) {
  return p === null || p.classTeacherOf.has(sectionId) || p.pairs.has(`${sectionId}|${subjectId}`);
}
