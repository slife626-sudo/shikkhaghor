import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, asc, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db } from '@/db';
import { memberships } from '@/db/schema';
import { saHolidays, saLeaves, saLogs, saMembers, saShifts, saSites } from '@/db/schema-staff';
import { getSession } from './auth';
import { getConfig, type LeaveType } from './config';
import {
  bdParts, datesBetween, dayStatus, DEFAULT_SHIFT, distanceM, holidayMap, leaveWorkDays, type Shift,
} from './staff-att-engine';
import type { getInstitution } from './tenant';
import { authSecret } from './secret';
import { startAttempt } from './throttle';
import { UserError } from './users';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;
export type Member = typeof saMembers.$inferSelect;

const cookieName = (inst: Inst) => `sa_${inst.id.slice(0, 8)}`;
const sign = (v: string) => createHmac('sha256', authSecret()).update('staff-att:' + v).digest('base64url').slice(0, 24);

/** মোবাইলে রাখা কুকি: কর্মী.PIN-সংস্করণ.মোবাইল-আইডি.স্বাক্ষর */
async function readCookie(inst: Inst) {
  const raw = (await cookies()).get(cookieName(inst))?.value ?? '';
  const [id, ver, dev, s] = raw.split('.');
  if (!id || !ver || !dev || !s) return null;
  const want = Buffer.from(sign(`${id}.${ver}.${dev}`)), got = Buffer.from(s);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id, ver: Number(ver), dev };
}
async function writeCookie(inst: Inst, m: Member, dev: string) {
  const v = `${m.id}.${m.pinVersion}.${dev}`;
  (await cookies()).set(cookieName(inst), `${v}.${sign(v)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 365,
  });
}
export async function clearStaffCookie(inst: Inst) {
  (await cookies()).delete(cookieName(inst));
}

/** এখন কে হাজিরা দিচ্ছেন: মোবাইলের কুকি, না থাকলে লগইন করা ব্যবহারকারীর সাথে যুক্ত কর্মী */
export async function currentMember(inst: Inst): Promise<{ m: Member; via: 'device' | 'login' } | null> {
  const c = await readCookie(inst);
  if (c && /^[0-9a-f-]{36}$/.test(c.id)) {
    const [m] = await db.select().from(saMembers).where(and(eq(saMembers.id, c.id), eq(saMembers.institutionId, inst.id))).limit(1);
    const lock = getConfig(inst.site, inst.type).staffAtt.deviceLock;
    if (m && m.active && m.pinVersion === c.ver && (!lock || !m.deviceId || m.deviceId === c.dev)) return { m, via: 'device' };
  }
  const s = await getSession();
  if (!s) return null;
  const [row] = await db.select({ m: saMembers }).from(saMembers)
    .innerJoin(memberships, eq(memberships.id, saMembers.membershipId))
    .where(and(eq(memberships.userId, s.uid), eq(saMembers.institutionId, inst.id), eq(saMembers.active, true))).limit(1);
  return row ? { m: row.m, via: 'login' } : null;
}

/** কোড + PIN দিয়ে এই মোবাইল নিবন্ধন */
export async function loginWithPin(inst: Inst, code: string, pin: string) {
  const [m] = await db.select().from(saMembers).where(and(eq(saMembers.institutionId, inst.id), eq(saMembers.code, code.trim()))).limit(1);
  const t = await startAttempt('pin', m ? { id: m.id } : { typed: `${inst.id}:${code.trim()}` });
  if (!t.ok) throw new UserError('অনেকবার ভুল হয়েছে — ১৫ মিনিট পরে চেষ্টা করুন, অথবা অফিসে যোগাযোগ করুন');
  // ভুল কোড আর ভুল PIN — একই বার্তা, যাতে কোড আন্দাজ করা না যায়
  if (!m || !m.pinHash || !(await bcrypt.compare(pin, m.pinHash))) throw new UserError('কোড বা PIN সঠিক নয়');
  await t.success();
  if (!m.active) throw new UserError('আপনার হাজিরা অ্যাকাউন্ট বন্ধ আছে — অফিসে যোগাযোগ করুন');
  const lock = getConfig(inst.site, inst.type).staffAtt.deviceLock;
  const old = await readCookie(inst);
  let dev = old?.id === m.id ? old.dev : randomBytes(12).toString('base64url');
  if (lock && m.deviceId && m.deviceId !== dev) {
    throw new UserError('আপনার হাজিরা অন্য একটি মোবাইলে নিবন্ধিত। নতুন মোবাইল ব্যবহার করতে অফিসকে "মোবাইল রিসেট" করতে বলুন।');
  }
  if (!lock) dev = m.deviceId ?? dev;
  if (!m.deviceId) await db.update(saMembers).set({ deviceId: dev }).where(eq(saMembers.id, m.id));
  await writeCookie(inst, { ...m, deviceId: dev }, dev);
  return m;
}

export const hashPin = (pin: string) => bcrypt.hash(pin, 10);

export async function shiftOf(m: Member): Promise<Shift & { name: string }> {
  if (!m.shiftId) return { ...DEFAULT_SHIFT, name: 'সাধারণ' };
  const [s] = await db.select().from(saShifts).where(eq(saShifts.id, m.shiftId)).limit(1);
  return s ? { name: s.name, start: s.start, end: s.end, graceMin: s.graceMin, weeklyOff: s.weeklyOff } : { ...DEFAULT_SHIFT, name: 'সাধারণ' };
}
export async function siteOf(m: Member) {
  if (!m.siteId) return null;
  const [s] = await db.select().from(saSites).where(eq(saSites.id, m.siteId)).limit(1);
  return s && s.active ? s : null;
}

export async function holidaysBetween(inst: Inst, from: string, to: string) {
  const rows = await db.select().from(saHolidays)
    .where(and(eq(saHolidays.institutionId, inst.id), lte(saHolidays.from, to), gte(saHolidays.to, from)));
  return holidayMap(rows);
}
/** অনুমোদিত ছুটির তারিখ → ধরন */
export async function leavesBetween(inst: Inst, memberIds: string[] | null, from: string, to: string, types: LeaveType[]) {
  const rows = await db.select().from(saLeaves).where(and(
    eq(saLeaves.institutionId, inst.id), eq(saLeaves.status, 'approved'), lte(saLeaves.from, to), gte(saLeaves.to, from),
  ));
  const out = new Map<string, Map<string, { type: string; paid: boolean }>>();
  for (const l of rows) {
    if (memberIds && !memberIds.includes(l.memberId)) continue;
    const paid = types.find((t) => t.name === l.type)?.paid ?? true;
    const m = out.get(l.memberId) ?? new Map();
    for (const d of datesBetween(l.from, l.to)) if (d >= from && d <= to) m.set(d, { type: l.type, paid });
    out.set(l.memberId, m);
  }
  return out;
}

/** আজকের অবস্থা — কর্মীর মোবাইলের পাতার জন্য */
export async function todayFor(inst: Inst, m: Member) {
  const now = new Date();
  const today = bdParts(now).date;
  const [shift, site, logRow, hol, lv] = await Promise.all([
    shiftOf(m), siteOf(m),
    db.select().from(saLogs).where(and(eq(saLogs.memberId, m.id), eq(saLogs.date, today))).limit(1),
    holidaysBetween(inst, today, today),
    leavesBetween(inst, [m.id], today, today, getConfig(inst.site, inst.type).staffAtt.leaveTypes),
  ]);
  const log = logRow[0] ?? null;
  const st = dayStatus({ date: today, now, shift, inAt: log?.inAt, outAt: log?.outAt, holiday: hol.get(today), leave: lv.get(m.id)?.get(today), joinDate: m.joinDate, leaveDate: m.leaveDate });
  return { today, shift, site, log, st };
}

export type PunchResult = { ok: boolean; message: string; dist?: number };

/** চেক-ইন / চেক-আউট — সময় সার্ভারের, লোকেশন যাচাই সার্ভারে */
export async function punch(inst: Inst, m: Member, type: 'in' | 'out', lat: number, lng: number, acc: number): Promise<PunchResult> {
  const opt = getConfig(inst.site, inst.type).staffAtt;
  const now = new Date();
  const today = bdParts(now).date;
  if (m.joinDate && today < m.joinDate) return { ok: false, message: 'আপনার যোগদানের তারিখ এখনো আসেনি' };
  if (m.leaveDate && today > m.leaveDate) return { ok: false, message: 'আপনার শেষ কর্মদিবস পার হয়ে গেছে' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return { ok: false, message: 'লোকেশন পাওয়া যায়নি — মোবাইলের Location চালু করে আবার চেষ্টা করুন' };
  }
  if (!Number.isFinite(acc) || acc <= 0 || acc > opt.maxAccuracy) {
    return { ok: false, message: `লোকেশন যথেষ্ট নির্ভুল নয় (${Math.round(acc || 0)} মিটার)। খোলা জায়গায় দাঁড়িয়ে, মোবাইলের GPS চালু রেখে আবার চেষ্টা করুন।` };
  }
  const site = await siteOf(m);
  if (!site) return { ok: false, message: 'আপনার হাজিরার লোকেশন ঠিক করা নেই — অফিসে যোগাযোগ করুন' };
  const dist = Math.round(distanceM(lat, lng, site.lat, site.lng));
  if (dist > site.radius) {
    return { ok: false, dist, message: `আপনি ${site.name} থেকে প্রায় ${dist} মিটার দূরে আছেন। ${site.radius} মিটারের ভেতরে এসে হাজিরা দিন।` };
  }
  const geo = { lat, lng, acc: Math.round(acc), dist };
  const [log] = await db.select().from(saLogs).where(and(eq(saLogs.memberId, m.id), eq(saLogs.date, today))).limit(1);
  const t = bdParts(now).time;
  if (type === 'in') {
    if (log?.inAt) return { ok: false, message: `আজ ${bdParts(log.inAt).time}-এ চেক-ইন হয়ে গেছে` };
    // একসাথে দুবার চাপলেও একটাই সারি (unique member_id+date)
    await db.insert(saLogs).values({
      institutionId: inst.id, memberId: m.id, date: today, inAt: now, inLat: geo.lat, inLng: geo.lng, inAcc: geo.acc, inDist: geo.dist, siteId: site.id,
    }).onConflictDoUpdate({
      target: [saLogs.memberId, saLogs.date],
      set: { inAt: sql`coalesce(${saLogs.inAt}, ${now.toISOString()}::timestamptz)`, inLat: geo.lat, inLng: geo.lng, inAcc: geo.acc, inDist: geo.dist, updatedAt: now },
    });
    return { ok: true, dist, message: `চেক-ইন সফল — ${t}` };
  }
  if (!log?.inAt) return { ok: false, message: 'আগে চেক-ইন দিন' };
  if (now.getTime() - new Date(log.inAt).getTime() < 60_000) return { ok: false, message: 'চেক-ইনের পর অন্তত ১ মিনিট পরে চেক-আউট দিন' };
  // আবার চেক-আউট দিলে শেষেরটাই থাকে (কাজ শেষে আবার বের হলে)
  await db.update(saLogs).set({ outAt: now, outLat: geo.lat, outLng: geo.lng, outAcc: geo.acc, outDist: geo.dist, updatedAt: now })
    .where(eq(saLogs.id, log.id));
  return { ok: true, dist, message: `${log.outAt ? 'চেক-আউট হালনাগাদ' : 'চেক-আউট সফল'} — ${t}` };
}

/** বছরের ছুটির হিসাব: ধরনভিত্তিক বরাদ্দ, ব্যবহৃত (অনুমোদিত), অপেক্ষমাণ */
export async function leaveBalance(inst: Inst, m: Member, year: string) {
  const types = getConfig(inst.site, inst.type).staffAtt.leaveTypes;
  const shift = await shiftOf(m);
  const [rows, hol] = await Promise.all([
    db.select().from(saLeaves).where(and(eq(saLeaves.memberId, m.id), lte(saLeaves.from, `${year}-12-31`), gte(saLeaves.to, `${year}-01-01`))).orderBy(desc(saLeaves.createdAt)),
    holidaysBetween(inst, `${year}-01-01`, `${year}-12-31`),
  ]);
  const hs = new Set(hol.keys());
  const days = (l: { from: string; to: string }) => leaveWorkDays(l.from < `${year}-01-01` ? `${year}-01-01` : l.from, l.to > `${year}-12-31` ? `${year}-12-31` : l.to, shift.weeklyOff, hs);
  const bal = types.map((t) => {
    const used = rows.filter((l) => l.type === t.name && l.status === 'approved').reduce((a, l) => a + days(l), 0);
    const pending = rows.filter((l) => l.type === t.name && l.status === 'pending').reduce((a, l) => a + days(l), 0);
    return { ...t, used, pending, left: t.days == null ? null : Math.max(0, t.days - used) };
  });
  return { bal, rows, days };
}

/** নতুন ছুটি (কর্মীর আবেদন বা অ্যাডমিনের দেওয়া) — ওভারল্যাপ ও বরাদ্দ যাচাই */
export async function addLeave(inst: Inst, m: Member, o: { type: string; from: string; to: string; reason: string; status: 'pending' | 'approved'; by?: string | null }) {
  const types = getConfig(inst.site, inst.type).staffAtt.leaveTypes;
  const t = types.find((x) => x.name === o.type);
  if (!t) throw new UserError('ছুটির ধরন বাছাই করুন');
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(o.from) || !iso.test(o.to)) throw new UserError('তারিখ দিন');
  if (o.to < o.from) throw new UserError('"পর্যন্ত" তারিখ "থেকে" তারিখের আগে হতে পারে না');
  if (datesBetween(o.from, o.to).length > 120) throw new UserError('একবারে ১২০ দিনের বেশি ছুটি দেওয়া যায় না');
  if (o.from.slice(0, 4) !== o.to.slice(0, 4)) throw new UserError('বছর পার হওয়া ছুটি দুই ভাগে দিন (৩১ ডিসেম্বর পর্যন্ত, তারপর ১ জানুয়ারি থেকে)');
  const [clash] = await db.select().from(saLeaves).where(and(
    eq(saLeaves.memberId, m.id), or(eq(saLeaves.status, 'pending'), eq(saLeaves.status, 'approved')),
    lte(saLeaves.from, o.to), gte(saLeaves.to, o.from),
  )).limit(1);
  if (clash) throw new UserError(`এই সময়ে আগেই ছুটি / আবেদন আছে (${clash.from} থেকে ${clash.to})`);
  const { bal, days } = await leaveBalance(inst, m, o.from.slice(0, 4));
  const need = days(o);
  if (need === 0) throw new UserError('এই তারিখগুলো সাপ্তাহিক বা প্রতিষ্ঠানের ছুটির দিন — ছুটি নেওয়ার দরকার নেই');
  const b = bal.find((x) => x.name === t.name)!;
  if (t.days != null && o.status === 'pending' && b.used + b.pending + need > t.days) {
    throw new UserError(`"${t.name}" বছরে ${t.days} দিন — ব্যবহৃত ${b.used}, অপেক্ষমাণ ${b.pending}। এই আবেদনে ${need} দিন লাগবে, তাই বরাদ্দ ছাড়িয়ে যাচ্ছে।`);
  }
  await db.insert(saLeaves).values({
    institutionId: inst.id, memberId: m.id, from: o.from, to: o.to, type: t.name, reason: o.reason.slice(0, 300) || null,
    status: o.status, decidedBy: o.status === 'approved' ? o.by ?? null : null,
  });
  return need;
}

/** সক্রিয় কর্মীরা (কোড অনুযায়ী) */
export async function activeMembers(inst: Inst) {
  return db.select().from(saMembers).where(and(eq(saMembers.institutionId, inst.id), eq(saMembers.active, true))).orderBy(asc(saMembers.code));
}
