/** কর্মচারী হাজিরার হিসাবের পরীক্ষা — চালান: npx tsx scripts/test-staff-att.ts */
import assert from 'node:assert/strict';
import { bdParts, dayStatus, distanceM, holidayMap, leaveWorkDays, monthDates, summarize, toMin } from '../src/lib/staff-att-engine';

// দূরত্ব: রাজশাহীর দুটি কাছাকাছি বিন্দু (~১১১ মিটার = ০.০০১ অক্ষাংশ)
assert.ok(Math.abs(distanceM(24.3629, 88.5968, 24.3639, 88.5968) - 111) < 2);
assert.equal(Math.round(distanceM(24, 88, 24, 88)), 0);
assert.equal(toMin('08:30'), 510); assert.equal(toMin('25:00'), null); assert.equal(toMin(''), null);
// UTC 02:15 = ঢাকা 08:15
const p = bdParts('2026-12-13T02:15:00Z');
assert.equal(p.date, '2026-12-13'); assert.equal(p.time, '08:15'); assert.equal(p.weekday, 0);
// UTC 19:30 আগের দিন = ঢাকা পরের দিন 01:30
assert.equal(bdParts('2026-12-12T19:30:00Z').date, '2026-12-13');
assert.equal(monthDates('2026-02').length, 28);

const shift = { start: '08:00', end: '16:00', graceMin: 10, weeklyOff: [5] };
const now = new Date('2026-12-13T12:00:00Z'); // ঢাকা সন্ধ্যা ৬টা, রবিবার
const at = (d: string, t: string) => new Date(`${d}T${t}:00+06:00`);
// সময়মতো
let r = dayStatus({ date: '2026-12-13', now, shift, inAt: at('2026-12-13', '08:05'), outAt: at('2026-12-13', '16:10') });
assert.equal(r.code, 'P'); assert.equal(r.lateMin, 0); assert.equal(r.workMin, 485); assert.equal(r.overMin, 10);
// দেরি (ছাড় ১০ মিনিট পেরোলে শিফট শুরু থেকে গোনা)
r = dayStatus({ date: '2026-12-13', now, shift, inAt: at('2026-12-13', '08:25'), outAt: at('2026-12-13', '15:30') });
assert.equal(r.code, 'L'); assert.equal(r.lateMin, 25); assert.equal(r.earlyMin, 30);
// ঠিক ছাড়ের সীমায় — দেরি নয়
assert.equal(dayStatus({ date: '2026-12-13', now, shift, inAt: at('2026-12-13', '08:10') }).code, 'P');
// OUT দেননি (দিন শেষ)
assert.equal(dayStatus({ date: '2026-12-12', now, shift, inAt: at('2026-12-12', '08:00') }).missingOut, true);
// আজ শিফট চলছে — OUT বাকি নয়, আসেননি = '?'
const morning = new Date('2026-12-13T04:00:00Z'); // ঢাকা ১০টা
assert.equal(dayStatus({ date: '2026-12-13', now: morning, shift, inAt: at('2026-12-13', '08:00') }).missingOut, false);
assert.equal(dayStatus({ date: '2026-12-13', now: morning, shift }).code, '?');
// অনুপস্থিত
assert.equal(dayStatus({ date: '2026-12-10', now, shift }).code, 'A');
// শুক্রবার সাপ্তাহিক ছুটি (১১ ডিসেম্বর ২০২৬ শুক্রবার)
assert.equal(dayStatus({ date: '2026-12-11', now, shift }).code, 'W');
// ছুটির দিন, ছুটি, যোগদানের আগে, ভবিষ্যৎ
assert.equal(dayStatus({ date: '2026-12-10', now, shift, holiday: 'বিজয় দিবস' }).code, 'H');
assert.equal(dayStatus({ date: '2026-12-10', now, shift, leave: { type: 'নৈমিত্তিক', paid: true } }).code, 'LV');
assert.equal(dayStatus({ date: '2026-12-10', now, shift, joinDate: '2026-12-12' }).code, '-');
assert.equal(dayStatus({ date: '2026-12-20', now, shift }).code, '-');
// রাতের শিফট ২২:০০–০৬:০০, ২৩:০০-এ IN, পরের দিন ০৬:০৫-এ OUT
const night = { start: '22:00', end: '06:00', graceMin: 10, weeklyOff: [] };
r = dayStatus({ date: '2026-12-12', now, shift: night, inAt: at('2026-12-12', '23:00'), outAt: at('2026-12-13', '06:05') });
assert.equal(r.code, 'L'); assert.equal(r.lateMin, 60); assert.equal(r.workMin, 425); assert.equal(r.overMin, 5);

// সারাংশ
const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d, i) =>
  dayStatus({ date: d, now, shift, inAt: i < 2 ? at(d, i ? '08:30' : '08:00') : null, outAt: i < 2 ? at(d, '16:00') : null, leave: i === 2 ? { type: 'x', paid: false } : null }));
const s = summarize(days.map((d, i) => ({ ...d, unpaid: i === 2 })));
assert.deepEqual([s.present, s.late, s.leave, s.absent, s.weekly, s.unpaidLeave, s.lateMin], [2, 1, 1, 1, 1, 1, 30]);

// ছুটির কর্মদিবস: ১০–১৬ ডিসেম্বর, শুক্রবার আর ১৬ ডিসেম্বর বাদ
const hm = holidayMap([{ from: '2026-12-16', to: '2026-12-16', name: 'বিজয় দিবস' }]);
assert.equal(leaveWorkDays('2026-12-10', '2026-12-16', [5], new Set(hm.keys())), 5);
console.log('সব পরীক্ষা পাস করেছে।');
