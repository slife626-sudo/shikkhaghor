'use server';

import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db, withTx } from '@/db';
import { institutions, memberships, sections, subjects } from '@/db/schema';
import { classRoutine } from '@/db/schema-extra';
import { getConfig } from '@/lib/config';
import { instBase } from '@/lib/paths';
import { teacherClashes, type Slot } from '@/lib/routine';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const base = (slug: string) => `${instBase(slug)}/admin/routine`;
const go = (url: string, k: string, v: string) => `${url}${url.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}`;

/** একটা শাখার পুরো রুটিন একবারে সেভ (খালি ঘর = মুছে যায়) */
export async function saveRoutine(slug: string, sectionId: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const back = `${base(slug)}?s=${sectionId}`;
  let url = back;
  try {
    const [sec] = await db.select().from(sections).where(and(eq(sections.id, sectionId), eq(sections.institutionId, inst.id)));
    if (!sec) throw new UserError('শাখা পাওয়া যায়নি');
    const cfg = getConfig(inst.site, inst.type);
    const [subs, ms] = await Promise.all([
      db.select({ id: subjects.id }).from(subjects).where(eq(subjects.classId, sec.classId)),
      db.select({ id: memberships.id }).from(memberships).where(eq(memberships.institutionId, inst.id)),
    ]);
    const okSub = new Set(subs.map((x) => x.id)), okT = new Set(ms.map((x) => x.id));
    const rows: Slot[] = [];
    for (const day of cfg.routine.days) {
      for (let p = 1; p <= cfg.routine.periods.length; p++) {
        const s = String(fd.get(`s_${day}_${p}`) ?? ''), t = String(fd.get(`t_${day}_${p}`) ?? '');
        const subjectId = okSub.has(s) ? s : null, teacherId = okT.has(t) ? t : null;
        if (subjectId || teacherId) rows.push({ sectionId: sec.id, day, period: p, subjectId, teacherId });
      }
    }
    await withTx(async (tx) => {
      await tx.delete(classRoutine).where(eq(classRoutine.sectionId, sec.id));
      if (rows.length) await tx.insert(classRoutine).values(rows.map((r) => ({ ...r, institutionId: inst.id })));
    });
    // শিক্ষক একই সময়ে অন্য শাখায় থাকলে সেভ হয়, তবে সতর্ক করে
    const ids = [...new Set(rows.map((r) => r.teacherId).filter((x): x is string => Boolean(x)))];
    const others = ids.length ? await db.select().from(classRoutine)
      .where(and(eq(classRoutine.institutionId, inst.id), ne(classRoutine.sectionId, sec.id), inArray(classRoutine.teacherId, ids))) : [];
    const clash = teacherClashes(rows, others);
    url = go(back, 'ok', clash.length ? `saved-clash-${clash.length}` : 'saved');
  } catch (e) {
    url = go(back, 'e', errorText(e));
  }
  revalidatePath(base(slug));
  redirect(url);
}

/** বার ও পিরিয়ডের সময় */
export async function saveRoutineSetup(slug: string, back: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let url = back.startsWith(base(slug)) ? back : base(slug);
  try {
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => fd.get(`d${d}`) === 'on');
    if (!days.length) throw new UserError('অন্তত একটা বার বাছাই করুন');
    const order = [6, 0, 1, 2, 3, 4, 5];
    days.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const periods: { label: string; start: string; end: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const label = String(fd.get(`pl${i}`) ?? '').trim().slice(0, 30);
      const start = String(fd.get(`ps${i}`) ?? '').slice(0, 5), end = String(fd.get(`pe${i}`) ?? '').slice(0, 5);
      if (label || start || end) periods.push({ label: label || `${periods.length + 1}`, start, end });
    }
    if (!periods.length) throw new UserError('অন্তত একটা পিরিয়ড দিন');
    const json = JSON.stringify({ routine: { days, periods } });
    await db.update(institutions).set({
      site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${json}::jsonb)`,
    }).where(eq(institutions.id, inst.id));
    url = go(url, 'ok', 'setup');
  } catch (e) {
    url = go(url, 'e', errorText(e));
  }
  revalidatePath(base(slug));
  redirect(url);
}
