import 'server-only';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { classes, memberships, sections, teacherAssignments } from '@/db/schema';
import { getConfig } from './config';
import type { Ctx } from './tenant';

export type SectionOpt = { id: string; label: string; classId: string };

/**
 * কে কোন শাখার হাজিরা নিতে পারবেন:
 * অ্যাডমিন — সব শাখা; শিক্ষক — যেসব শাখায় তিনি শ্রেণি শিক্ষক বা কোনো বিষয়ের শিক্ষক (একাডেমিক সেটআপ থেকে বরাদ্দ)।
 */
export async function allowedSections(ctx: Ctx): Promise<SectionOpt[]> {
  const rows = await db
    .select({ id: sections.id, sec: sections.name, cls: classes.name, classId: classes.id, order: classes.sortOrder })
    .from(sections)
    .innerJoin(classes, eq(classes.id, sections.classId))
    .where(eq(sections.institutionId, ctx.inst.id))
    .orderBy(asc(classes.sortOrder), asc(sections.name));
  // নিষ্ক্রিয় শ্রেণির শাখা বাছাইয়ে আসে না (একাডেমিক সেটআপ)
  const off = new Set(getConfig(ctx.inst.site, ctx.inst.type).inactiveClasses);
  const all = rows.filter((r) => !off.has(r.classId)).map((r) => ({ id: r.id, classId: r.classId, label: `${r.cls} · ${r.sec}` }));
  if (ctx.role === 'admin') return all;

  const m = await db.query.memberships.findFirst({
    where: and(eq(memberships.userId, ctx.session.uid), eq(memberships.institutionId, ctx.inst.id)),
  });
  if (!m) return [];
  const mine = await db.select({ sid: teacherAssignments.sectionId }).from(teacherAssignments)
    .where(and(eq(teacherAssignments.membershipId, m.id), inArray(teacherAssignments.sectionId, all.map((a) => a.id))));
  const ids = new Set(mine.map((x) => x.sid));
  return all.filter((a) => ids.has(a.id));
}

/** শুক্রবার কিনা (তারিখ 'YYYY-MM-DD') */
export function isFriday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 5;
}

/** মাসের দিনগুলো: '2026-12' → ['2026-12-01', …] */
export function daysOfMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
}
