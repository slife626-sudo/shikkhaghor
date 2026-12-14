import 'server-only';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { cache } from 'react';
import { db } from '@/db';
import { students } from '@/db/schema';
import { studentYears } from '@/db/schema-years';
import { isMissingTable, orEmpty } from './db-ready';
import { getCurrentYear } from './tenant';
import { UserError } from './users';

export type Placement = { classId: string; sectionId: string; roll: number };

/**
 * এই শিক্ষাবর্ষ কি বন্ধ হয়ে গেছে (বর্ষ সমাপনী হয়ে ইতিহাস লেখা আছে)?
 * হলে সেই বছরের পরীক্ষায় শিক্ষার্থীর শ্রেণি-রোল ইতিহাস থেকে নিতে হবে, এখনকারটা নয়।
 * SQL আপডেট না চালানো থাকলে বা পুরোনো ডেটায় — false, অর্থাৎ আগের মতোই চলে।
 */
export const isClosedYear = cache(async (institutionId: string, yearId: string) => {
  const cur = await getCurrentYear(institutionId);
  if (!cur || cur.id === yearId) return false;
  try {
    const r = await db.select({ y: studentYears.yearId }).from(studentYears)
      .where(and(eq(studentYears.institutionId, institutionId), eq(studentYears.yearId, yearId))).limit(1);
    return r.length > 0;
  } catch (e) {
    if (isMissingTable(e)) return false;
    throw e;
  }
});

/** বন্ধ বছরে কারা কোন শ্রেণি/শাখা/রোলে ছিল; বছর বন্ধ না হলে null (তখন এখনকার তথ্যই ঠিক) */
export async function pastPlacements(
  institutionId: string, yearId: string, f: { classId?: string; sectionId?: string; ids?: string[] } = {},
): Promise<Map<string, Placement> | null> {
  if (!(await isClosedYear(institutionId, yearId))) return null;
  if (f.ids && !f.ids.length) return new Map();
  const where: (SQL | undefined)[] = [
    eq(studentYears.institutionId, institutionId), eq(studentYears.yearId, yearId),
    f.classId ? eq(studentYears.classId, f.classId) : undefined,
    f.sectionId ? eq(studentYears.sectionId, f.sectionId) : undefined,
    f.ids ? inArray(studentYears.studentId, f.ids) : undefined,
  ];
  const rows = await orEmpty(db.select().from(studentYears).where(and(...where)));
  return new Map(rows.map((r) => [r.studentId, { classId: r.classId, sectionId: r.sectionId, roll: r.roll }]));
}

/** বন্ধ বছরের রোল (মার্কশিট/টেবুলেশনে) — বছর বন্ধ না হলে ফাঁকা */
export async function pastRolls(institutionId: string, yearId: string, ids: string[]) {
  const m = await pastPlacements(institutionId, yearId, { ids });
  return new Map([...(m ?? new Map<string, Placement>()).entries()].map(([k, v]) => [k, v.roll]));
}

export const CLOSED_YEAR_TEXT = 'এই পরীক্ষা আগের (বন্ধ হয়ে যাওয়া) শিক্ষাবর্ষের — নম্বর বা নিয়ম আর বদলানো যাবে না। ফলাফল, মার্কশিট ও টেবুলেশন দেখা ও প্রিন্ট করা যাবে।';

/** বন্ধ বছরের পরীক্ষায় নম্বর/নিয়ম বদলানো আটকায় — নইলে নতুন শ্রেণির শিক্ষার্থী পুরোনো ফলে ঢুকে যেত */
export async function assertOpenYear(institutionId: string, yearId: string) {
  if (await isClosedYear(institutionId, yearId)) throw new UserError(CLOSED_YEAR_TEXT);
}

/**
 * কোয়েরিতে রোলের ঘর: বছর বন্ধ হলে সেই বছরের রোল (ইতিহাস থেকে), নইলে এখনকার রোল।
 * select({ roll: await rollSql(...) }) আর orderBy(asc(...)) দুই জায়গাতেই চলে।
 */
export async function rollSql(institutionId: string, yearId: string): Promise<SQL<number>> {
  if (!(await isClosedYear(institutionId, yearId))) return sql<number>`${students.roll}`.mapWith(Number);
  return sql<number>`coalesce((select ${studentYears.roll} from ${studentYears} where ${studentYears.studentId} = ${students.id} and ${studentYears.yearId} = ${yearId}), ${students.roll})`.mapWith(Number);
}
