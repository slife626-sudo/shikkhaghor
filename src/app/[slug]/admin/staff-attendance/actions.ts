'use server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions, memberships, users } from '@/db/schema';
import { saHolidays, saLeaves, saLogs, saMembers, saShifts, saSites } from '@/db/schema-staff';
import { cleanLeaveTypes } from '@/lib/config';
import { instBase } from '@/lib/paths';
import { addLeave, hashPin } from '@/lib/staff-att';
import { toMin } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import { clearAttempts } from '@/lib/throttle';
import { errorText, UserError } from '@/lib/users';

const BN = '০১২৩৪৫৬৭৮৯';
const ascii = (s: unknown) => String(s ?? '').replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).trim();
const txt = (fd: FormData, k: string, max = 120) => String(fd.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isoOrNull = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const uuid = (v: string) => (/^[0-9a-f-]{36}$/.test(v) ? v : null);

/** সব অ্যাকশনের ধাঁচ: অ্যাডমিন যাচাই → কাজ → সফল/ভুল বার্তাসহ ফেরা */
async function run(slug: string, back: string, fn: (inst: Awaited<ReturnType<typeof requireMember>>) => Promise<string>) {
  const ctx = await requireMember(slug, ['admin']);
  let ok = '', error = '';
  try { ok = await fn(ctx); } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}`, 'layout');
  const url = `${instBase(slug)}/admin/staff-attendance${back}`;
  redirect(url + (url.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + encodeURIComponent(ok)));
}

/* ---------------- লোকেশন ---------------- */
export async function saveSite(slug: string, fd: FormData) {
  await run(slug, '/setup', async ({ inst }) => {
    const id = uuid(txt(fd, 'id'));
    const name = txt(fd, 'name', 60);
    const lat = Number(ascii(fd.get('lat'))), lng = Number(ascii(fd.get('lng'))), radius = Math.round(Number(ascii(fd.get('radius'))) || 100);
    if (!name) throw new UserError('লোকেশনের নাম দিন');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      throw new UserError('অক্ষাংশ / দ্রাঘিমাংশ সঠিক নয় — "আমার এখনকার লোকেশন" চাপুন বা Google Maps থেকে কপি করুন');
    }
    if (radius < 20 || radius > 2000) throw new UserError('সীমা ২০ থেকে ২০০০ মিটারের মধ্যে দিন');
    const v = { name, lat, lng, radius, active: fd.get('active') !== 'off' };
    if (id) await db.update(saSites).set(v).where(and(eq(saSites.id, id), eq(saSites.institutionId, inst.id)));
    else await db.insert(saSites).values({ ...v, institutionId: inst.id });
    return 'লোকেশন সেভ হয়েছে';
  });
}
export async function deleteSite(slug: string, id: string) {
  await run(slug, '/setup', async ({ inst }) => {
    await db.update(saSites).set({ active: false }).where(and(eq(saSites.id, id), eq(saSites.institutionId, inst.id)));
    return 'লোকেশন বন্ধ করা হয়েছে';
  });
}

/* ---------------- শিফট ---------------- */
export async function saveShift(slug: string, fd: FormData) {
  await run(slug, '/setup', async ({ inst }) => {
    const id = uuid(txt(fd, 'id'));
    const name = txt(fd, 'name', 40), start = txt(fd, 'start', 5), end = txt(fd, 'end', 5);
    if (!name) throw new UserError('শিফটের নাম দিন');
    if (toMin(start) == null || toMin(end) == null) throw new UserError('শুরু ও শেষের সময় দিন');
    const grace = Math.round(Number(ascii(fd.get('grace'))) || 0);
    if (grace < 0 || grace > 120) throw new UserError('দেরির ছাড় ০–১২০ মিনিট');
    const weeklyOff = fd.getAll('off').map((x) => Number(x)).filter((n) => n >= 0 && n <= 6);
    const v = { name, start, end, graceMin: grace, weeklyOff };
    if (id) await db.update(saShifts).set(v).where(and(eq(saShifts.id, id), eq(saShifts.institutionId, inst.id)));
    else await db.insert(saShifts).values({ ...v, institutionId: inst.id });
    return 'শিফট সেভ হয়েছে';
  });
}
export async function deleteShift(slug: string, id: string) {
  await run(slug, '/setup', async ({ inst }) => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(saMembers).where(eq(saMembers.shiftId, id));
    if (n) throw new UserError(`${n} জন কর্মী এই শিফটে আছেন — আগে তাঁদের অন্য শিফটে দিন`);
    await db.delete(saShifts).where(and(eq(saShifts.id, id), eq(saShifts.institutionId, inst.id)));
    return 'শিফট মুছে ফেলা হয়েছে';
  });
}

/* ---------------- ছুটির দিন ---------------- */
export async function addHoliday(slug: string, fd: FormData) {
  await run(slug, '/setup', async ({ inst }) => {
    const from = isoOrNull(txt(fd, 'from')), to = isoOrNull(txt(fd, 'to')) ?? from, name = txt(fd, 'name', 60);
    if (!from || !to || !name) throw new UserError('তারিখ ও নাম দিন');
    if (to < from) throw new UserError('"পর্যন্ত" তারিখ আগে হতে পারে না');
    await db.insert(saHolidays).values({ institutionId: inst.id, from, to, name });
    return 'ছুটির দিন যোগ হয়েছে';
  });
}
export async function deleteHoliday(slug: string, id: string) {
  await run(slug, '/setup', async ({ inst }) => {
    await db.delete(saHolidays).where(and(eq(saHolidays.id, id), eq(saHolidays.institutionId, inst.id)));
    return 'মুছে ফেলা হয়েছে';
  });
}

/* ---------------- সেটিংস ও ছুটির ধরন (institutions.site.config.staffAtt) ---------------- */
export async function saveAttSettings(slug: string, fd: FormData) {
  await run(slug, '/setup', async ({ inst }) => {
    const acc = Math.round(Number(ascii(fd.get('maxAccuracy'))));
    if (!(acc >= 10 && acc <= 1000)) throw new UserError('GPS নির্ভুলতার সীমা ১০–১০০০ মিটার');
    const names = fd.getAll('lt_name').map(String), days = fd.getAll('lt_days').map(String), paid = fd.getAll('lt_paid').map(String);
    const leaveTypes = cleanLeaveTypes(names.map((n, i) => ({ name: n, days: ascii(days[i]) === '' ? null : Number(ascii(days[i])), paid: paid[i] !== 'no' })));
    if (!leaveTypes.length) throw new UserError('অন্তত একটি ছুটির ধরন রাখুন');
    const v = { maxAccuracy: acc, deviceLock: fd.get('deviceLock') === 'on', selfLeave: fd.get('selfLeave') === 'on', leaveTypes };
    await db.update(institutions).set({
      site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${JSON.stringify({ staffAtt: v })}::jsonb)`,
    }).where(eq(institutions.id, inst.id));
    return 'সেটিংস সেভ হয়েছে';
  });
}

/* ---------------- কর্মী ---------------- */
export async function saveMember(slug: string, fd: FormData) {
  await run(slug, '/members', async ({ inst }) => {
    const id = uuid(txt(fd, 'id'));
    const code = ascii(txt(fd, 'code', 12)), name = txt(fd, 'name', 80);
    if (!/^[0-9A-Za-z-]{1,12}$/.test(code)) throw new UserError('কর্মী-কোড দিন (সংখ্যা/ইংরেজি অক্ষর, ১২টির মধ্যে)');
    if (!name) throw new UserError('নাম দিন');
    const pin = ascii(fd.get('pin'));
    if (pin && !/^\d{4,8}$/.test(pin)) throw new UserError('PIN ৪–৮ অঙ্কের সংখ্যা হবে');
    if (!id && !pin) throw new UserError('নতুন কর্মীর জন্য PIN দিন');
    const membershipId = uuid(txt(fd, 'membershipId'));
    if (membershipId) {
      const [ok] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.id, membershipId), eq(memberships.institutionId, inst.id))).limit(1);
      if (!ok) throw new UserError('লগইন অ্যাকাউন্ট পাওয়া যায়নি');
      const [dup] = await db.select({ id: saMembers.id }).from(saMembers).where(and(eq(saMembers.membershipId, membershipId), eq(saMembers.institutionId, inst.id))).limit(1);
      if (dup && dup.id !== id) throw new UserError('এই লগইন অ্যাকাউন্ট অন্য কর্মীর সাথে যুক্ত');
    }
    const [dupCode] = await db.select({ id: saMembers.id }).from(saMembers).where(and(eq(saMembers.institutionId, inst.id), eq(saMembers.code, code))).limit(1);
    if (dupCode && dupCode.id !== id) throw new UserError(`কোড ${code} আগেই অন্য কর্মীকে দেওয়া`);
    const v = {
      code, name, designation: txt(fd, 'designation', 60) || null, phone: txt(fd, 'phone', 20) || null, membershipId,
      siteId: uuid(txt(fd, 'siteId')), shiftId: uuid(txt(fd, 'shiftId')),
      joinDate: isoOrNull(txt(fd, 'joinDate')), leaveDate: isoOrNull(txt(fd, 'leaveDate')), active: fd.get('active') !== 'off',
    };
    if (id) {
      const patch = pin ? { ...v, pinHash: await hashPin(pin), pinVersion: sql`${saMembers.pinVersion} + 1` } : v;
      await db.update(saMembers).set(patch).where(and(eq(saMembers.id, id), eq(saMembers.institutionId, inst.id)));
      if (pin) await clearAttempts('pin', id);
      return pin ? 'সেভ হয়েছে — নতুন PIN দিয়ে আবার লগইন করতে হবে' : 'সেভ হয়েছে';
    }
    await db.insert(saMembers).values({ ...v, institutionId: inst.id, pinHash: await hashPin(pin) });
    return `${name} যোগ হয়েছেন — কোড ${code}`;
  });
}

/** অন্য মোবাইলে হাজিরা দিতে চাইলে — পুরোনো মোবাইলের লগইনও বাতিল হয় */
export async function resetDevice(slug: string, id: string) {
  await run(slug, '/members', async ({ inst }) => {
    await db.update(saMembers).set({ deviceId: null, pinVersion: sql`${saMembers.pinVersion} + 1` })
      .where(and(eq(saMembers.id, id), eq(saMembers.institutionId, inst.id)));
    if (uuid(id)) await clearAttempts('pin', id);
    return 'মোবাইল রিসেট হয়েছে — কর্মী নতুন মোবাইলে কোড ও PIN দিয়ে লগইন করবেন';
  });
}

/** লগইন থাকা সবাইকে (শিক্ষক, হিসাবরক্ষক, অ্যাডমিন) একবারে কর্মী তালিকায় আনা */
export async function importLoginUsers(slug: string, fd: FormData) {
  await run(slug, '/members', async ({ inst }) => {
    const pin = ascii(fd.get('pin'));
    if (!/^\d{4,8}$/.test(pin)) throw new UserError('সবার জন্য একটি শুরুর PIN দিন (৪–৮ অঙ্ক)');
    const ms = await db.select({ id: memberships.id, name: users.name, phone: users.phone, designation: memberships.designation, role: memberships.role })
      .from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.institutionId, inst.id));
    const have = await db.select({ ms: saMembers.membershipId, code: saMembers.code }).from(saMembers).where(eq(saMembers.institutionId, inst.id));
    const linked = new Set(have.map((h) => h.ms).filter(Boolean));
    let next = Math.max(100, ...have.map((h) => Number(h.code)).filter(Number.isFinite)) + 1;
    const todo = ms.filter((m) => !linked.has(m.id));
    if (!todo.length) return 'সবাই আগেই তালিকায় আছেন';
    const hash = await hashPin(pin);
    const siteId = uuid(txt(fd, 'siteId')), shiftId = uuid(txt(fd, 'shiftId'));
    const codes = new Set(have.map((h) => h.code));
    await db.insert(saMembers).values(todo.map((m) => {
      while (codes.has(String(next))) next++;
      const code = String(next++); codes.add(code);
      return { institutionId: inst.id, membershipId: m.id, code, name: m.name, phone: m.phone, designation: m.designation || ({ admin: 'অ্যাডমিন', teacher: 'শিক্ষক', accountant: 'হিসাবরক্ষক' } as const)[m.role], pinHash: hash, siteId, shiftId };
    }));
    return `${todo.length} জন যোগ হয়েছেন`;
  });
}

/* ---------------- ছুটি ---------------- */
export async function decideLeave(slug: string, id: string, fd: FormData) {
  await run(slug, '/leaves', async ({ inst, session }) => {
    const status = txt(fd, 'status');
    if (status !== 'approved' && status !== 'rejected') throw new UserError('অবস্থা ভুল');
    await db.update(saLeaves).set({ status, note: txt(fd, 'note', 200) || null, decidedBy: session.uid })
      .where(and(eq(saLeaves.id, id), eq(saLeaves.institutionId, inst.id), eq(saLeaves.status, 'pending')));
    return status === 'approved' ? 'ছুটি অনুমোদিত' : 'আবেদন বাতিল';
  });
}
export async function deleteLeave(slug: string, id: string) {
  await run(slug, '/leaves', async ({ inst }) => {
    await db.delete(saLeaves).where(and(eq(saLeaves.id, id), eq(saLeaves.institutionId, inst.id)));
    return 'ছুটি মুছে ফেলা হয়েছে';
  });
}
export async function adminAddLeave(slug: string, fd: FormData) {
  await run(slug, '/leaves', async ({ inst, session }) => {
    const id = uuid(txt(fd, 'memberId'));
    const [m] = id ? await db.select().from(saMembers).where(and(eq(saMembers.id, id), eq(saMembers.institutionId, inst.id))).limit(1) : [];
    if (!m) throw new UserError('কর্মী বাছাই করুন');
    const from = txt(fd, 'from'), to = txt(fd, 'to') || from;
    const n = await addLeave(inst, m, { type: txt(fd, 'type'), from, to, reason: txt(fd, 'reason', 300), status: 'approved', by: session.uid });
    return `${m.name}-এর ${n} দিনের ছুটি যোগ হয়েছে`;
  });
}

/* ---------------- দিনের হাজিরা সংশোধন ---------------- */
export async function saveDay(slug: string, fd: FormData) {
  const memberId = uuid(txt(fd, 'memberId')) ?? '', date = isoOrNull(txt(fd, 'date')) ?? '';
  await run(slug, `/day?m=${memberId}&d=${date}`, async ({ inst, session }) => {
    const [m] = memberId ? await db.select().from(saMembers).where(and(eq(saMembers.id, memberId), eq(saMembers.institutionId, inst.id))).limit(1) : [];
    if (!m || !date) throw new UserError('কর্মী ও তারিখ পাওয়া যায়নি');
    const tin = txt(fd, 'in', 5), tout = txt(fd, 'out', 5), note = txt(fd, 'note', 200);
    if (!note) throw new UserError('সংশোধনের কারণ লিখুন (অডিটের জন্য)');
    const at = (t: string) => (toMin(t) == null ? null : new Date(`${date}T${t}:00+06:00`));
    const inAt = at(tin);
    let outAt = at(tout);
    if (tin && !inAt) throw new UserError('আসার সময় সঠিক নয়');
    if (tout && !outAt) throw new UserError('যাওয়ার সময় সঠিক নয়');
    if (outAt && !inAt) throw new UserError('যাওয়ার সময় দিলে আসার সময়ও দিন');
    // রাতের শিফট: যাওয়ার সময় আসার আগে হলে পরের দিন
    if (inAt && outAt && outAt <= inAt) outAt = new Date(outAt.getTime() + 86400000);
    await db.insert(saLogs).values({ institutionId: inst.id, memberId: m.id, date, inAt, outAt, siteId: m.siteId, source: 'manual', note, editedBy: session.uid })
      .onConflictDoUpdate({ target: [saLogs.memberId, saLogs.date], set: { inAt, outAt, source: 'manual', note, editedBy: session.uid, updatedAt: new Date() } });
    return 'হাজিরা সংশোধন হয়েছে';
  });
}
export async function clearDay(slug: string, fd: FormData) {
  const memberId = uuid(txt(fd, 'memberId')) ?? '', date = isoOrNull(txt(fd, 'date')) ?? '';
  await run(slug, `/day?m=${memberId}&d=${date}`, async ({ inst }) => {
    await db.delete(saLogs).where(and(eq(saLogs.memberId, memberId), eq(saLogs.date, date), eq(saLogs.institutionId, inst.id)));
    return 'এই দিনের হাজিরা মুছে ফেলা হয়েছে';
  });
}

/** একসাথে অনেককে নিষ্ক্রিয়/সক্রিয় — দরকার হলে */
export async function setActive(slug: string, ids: string[], active: boolean) {
  await run(slug, '/members', async ({ inst }) => {
    const ok = ids.filter((x) => uuid(x));
    if (ok.length) await db.update(saMembers).set({ active }).where(and(eq(saMembers.institutionId, inst.id), inArray(saMembers.id, ok)));
    return 'সেভ হয়েছে';
  });
}
