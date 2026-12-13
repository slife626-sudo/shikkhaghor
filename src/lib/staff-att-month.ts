import 'server-only';
import { and, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/db';
import { saLogs } from '@/db/schema-staff';
import { getConfig } from './config';
import { activeMembers, holidaysBetween, leavesBetween, shiftOf } from './staff-att';
import { bdParts, dayStatus, monthDates, summarize, type DayResult } from './staff-att-engine';
import type { getInstitution } from './tenant';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;

/** মাসের রেজিস্টার: প্রতি কর্মীর প্রতি দিনের অবস্থা আর সারাংশ (রেজিস্টার পাতা ও CSV দুজনেই ব্যবহার করে) */
export async function monthRegister(inst: Inst, ym: string) {
  const cfg = getConfig(inst.site, inst.type);
  const dates = monthDates(ym);
  const from = dates[0], to = dates[dates.length - 1];
  const now = new Date();
  const [members, logs, hol, lv] = await Promise.all([
    activeMembers(inst),
    db.select().from(saLogs).where(and(eq(saLogs.institutionId, inst.id), gte(saLogs.date, from), lte(saLogs.date, to))),
    holidaysBetween(inst, from, to),
    leavesBetween(inst, null, from, to, cfg.staffAtt.leaveTypes),
  ]);
  const byKey = new Map(logs.map((l) => [`${l.memberId}|${l.date}`, l]));
  const rows = [];
  for (const m of members) {
    const shift = await shiftOf(m);
    const days: (DayResult & { d: string; unpaid: boolean; manual: boolean })[] = dates.map((d) => {
      const l = byKey.get(`${m.id}|${d}`);
      const leave = lv.get(m.id)?.get(d) ?? null;
      return { d, unpaid: leave?.paid === false, manual: l?.source === 'manual', ...dayStatus({ date: d, now, shift, inAt: l?.inAt, outAt: l?.outAt, holiday: hol.get(d), leave, joinDate: m.joinDate, leaveDate: m.leaveDate }) };
    });
    rows.push({ m, shift, days, sum: summarize(days) });
  }
  return { dates, rows, hol, today: bdParts(now).date };
}
