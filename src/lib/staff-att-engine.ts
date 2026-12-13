/**
 * কর্মচারী হাজিরার হিসাব — দূরত্ব, দেরি, আগে চলে যাওয়া, কাজের সময়, দিনের অবস্থা, মাসের সারাংশ।
 * ডেটাবেস নেই, তাই আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-staff-att.ts
 * বাংলাদেশে ডেলাইট সেভিং নেই — স্থানীয় সময় = UTC + ৬ ঘণ্টা।
 */

const BD_OFFSET_MIN = 6 * 60;

/** দুই বিন্দুর দূরত্ব (মিটার) — হ্যাভারসাইন */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const x = (lat2 - lat1) * r, y = (lng2 - lng1) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(y / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** "HH:MM" → মিনিট; ভুল হলে null */
export function toMin(t?: string | null) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}
export const fromMin = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;

/** একটা মুহূর্তের বাংলাদেশ সময়ে তারিখ, সময়, দিনের মিনিট আর সপ্তাহের দিন (০ = রবি) */
export function bdParts(at: Date | string) {
  const d = new Date(new Date(at).getTime() + BD_OFFSET_MIN * 60000);
  const date = d.toISOString().slice(0, 10);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return { date, time: fromMin(min), min, weekday: d.getUTCDay() };
}
export const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
export const WEEKDAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];

/** দুই তারিখের মাঝের সব তারিখ (দুটোসহ), সর্বোচ্চ ৪০০ দিন */
export function datesBetween(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(from + 'T00:00:00Z'), e = new Date(to + 'T00:00:00Z');
  for (let i = 0; d <= e && i < 400; i++, d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
export function monthDates(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return datesBetween(`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`);
}

export type Shift = { start: string; end: string; graceMin: number; weeklyOff: number[] };
export const DEFAULT_SHIFT: Shift = { start: '08:00', end: '16:00', graceMin: 10, weeklyOff: [5] };

/**
 * দিনের অবস্থা:
 *  P উপস্থিত · L দেরিতে · A অনুপস্থিত · LV ছুটিতে · H ছুটির দিন · W সাপ্তাহিক ছুটি
 *  ? আজ এখনো আসেননি (শিফট শেষ হয়নি) · - হিসাবের বাইরে (যোগদানের আগে / শেষ কর্মদিবসের পরে / ভবিষ্যৎ)
 */
export type DayCode = 'P' | 'L' | 'A' | 'LV' | 'H' | 'W' | '?' | '-';
export const DAY_LABEL: Record<DayCode, string> = {
  P: 'উপস্থিত', L: 'দেরিতে', A: 'অনুপস্থিত', LV: 'ছুটিতে', H: 'ছুটির দিন', W: 'সাপ্তাহিক ছুটি', '?': 'এখনো আসেননি', '-': '—',
};

export type DayInput = {
  date: string;
  /** এখনকার মুহূর্ত — "আজ" আর "শিফট শেষ হয়েছে কি না" বোঝার জন্য */
  now: Date;
  shift: Shift;
  inAt?: Date | string | null;
  outAt?: Date | string | null;
  holiday?: string | null;
  leave?: { type: string; paid: boolean } | null;
  joinDate?: string | null;
  leaveDate?: string | null;
};
export type DayResult = {
  code: DayCode; inTime: string; outTime: string;
  lateMin: number; earlyMin: number; workMin: number; overMin: number;
  missingOut: boolean; worked: boolean; note: string;
};

export function dayStatus(x: DayInput): DayResult {
  const today = bdParts(x.now);
  const r: DayResult = { code: '-', inTime: '', outTime: '', lateMin: 0, earlyMin: 0, workMin: 0, overMin: 0, missingOut: false, worked: false, note: '' };
  if (x.joinDate && x.date < x.joinDate) return r;
  if (x.leaveDate && x.date > x.leaveDate) return r;
  if (x.date > today.date) return r;

  const st = toMin(x.shift.start) ?? 480, en0 = toMin(x.shift.end) ?? 960;
  const overnight = en0 <= st;
  const en = overnight ? en0 + 1440 : en0;

  if (x.inAt) {
    const i = bdParts(x.inAt);
    // রাতের শিফটে মধ্যরাতের পরে IN হলে আগের দিনের সাথে তুলনা নয় — সাধারণ ক্ষেত্রে একই দিন
    const inMin = i.min + (i.date > x.date ? 1440 : 0);
    r.inTime = i.time; r.worked = true;
    r.lateMin = Math.max(0, inMin - st - Math.max(0, x.shift.graceMin)) > 0 ? inMin - st : 0;
    if (x.outAt) {
      const o = bdParts(x.outAt);
      const outMin = o.min + (o.date > x.date ? 1440 : 0);
      r.outTime = o.time;
      r.workMin = Math.max(0, outMin - inMin);
      r.earlyMin = Math.max(0, en - outMin);
      r.overMin = Math.max(0, outMin - en);
    } else {
      // আজ শিফট চলছে হলে "OUT বাকি" নয়
      r.missingOut = !(x.date === today.date && today.min < en);
    }
  }

  if (x.holiday) { r.code = 'H'; r.note = x.holiday; return r; }
  if (x.shift.weeklyOff.includes(weekdayOf(x.date))) { r.code = 'W'; return r; }
  if (x.leave && !r.worked) { r.code = 'LV'; r.note = x.leave.type; return r; }
  if (r.worked) { r.code = r.lateMin > 0 ? 'L' : 'P'; return r; }
  if (x.date === today.date && today.min < en) { r.code = '?'; return r; }
  r.code = 'A';
  return r;
}

export type MonthSummary = {
  workDays: number; present: number; late: number; absent: number; leave: number; holiday: number; weekly: number;
  lateMin: number; earlyMin: number; workMin: number; overMin: number; missingOut: number; unpaidLeave: number;
};
export function summarize(days: (DayResult & { unpaid?: boolean })[]): MonthSummary {
  const s: MonthSummary = { workDays: 0, present: 0, late: 0, absent: 0, leave: 0, holiday: 0, weekly: 0, lateMin: 0, earlyMin: 0, workMin: 0, overMin: 0, missingOut: 0, unpaidLeave: 0 };
  for (const d of days) {
    if (d.code === 'P' || d.code === 'L') { s.present++; s.workDays++; }
    if (d.code === 'L') { s.late++; s.lateMin += d.lateMin; }
    if (d.code === 'A') { s.absent++; s.workDays++; }
    if (d.code === 'LV') { s.leave++; s.workDays++; if (d.unpaid) s.unpaidLeave++; }
    if (d.code === 'H') s.holiday++;
    if (d.code === 'W') s.weekly++;
    if (d.worked) { s.earlyMin += d.earlyMin; s.workMin += d.workMin; s.overMin += d.overMin; }
    if (d.missingOut) s.missingOut++;
  }
  return s;
}

/** ছুটির আবেদনে কত কর্মদিবস পড়ে (সাপ্তাহিক ছুটি ও প্রতিষ্ঠানের ছুটি বাদে) */
export function leaveWorkDays(from: string, to: string, weeklyOff: number[], holidays: Set<string>) {
  return datesBetween(from, to).filter((d) => !weeklyOff.includes(weekdayOf(d)) && !holidays.has(d)).length;
}

/** ছুটির পরিসীমাগুলো → তারিখের সেট/ম্যাপ */
export function holidayMap(list: { from: string; to: string; name: string }[]) {
  const m = new Map<string, string>();
  for (const h of list) for (const d of datesBetween(h.from, h.to)) if (!m.has(d)) m.set(d, h.name);
  return m;
}

export const minText = (m: number) => {
  const BN = '০১২৩৪৫৬৭৮৯';
  const b = (n: number) => String(n).replace(/\d/g, (d) => BN[+d]);
  if (!m) return '০';
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? `${b(h)} ঘ ${mm ? b(mm) + ' মি' : ''}`.trim() : `${b(mm)} মি`;
};
