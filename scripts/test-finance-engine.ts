/**
 * হিসাব কেন্দ্রের ইঞ্জিনের পরীক্ষা — ডেটাবেস লাগে না।
 * চালান: npx tsx scripts/test-finance-engine.ts
 */
import assert from 'node:assert/strict';
import {
  addDays, agingBucket, BN_WORDS_COUNT, takaInWords, applyConcessions, daysBetween, fineApplies, parseLines, parseTaka, periodFor, runningBalance, salaryOf, sourceOf,
  type Concession,
} from '../src/lib/finance-engine';

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log('✓', name); };
const c = (x: Partial<Concession>): Concession => ({ headId: null, mode: 'pct', value: 0, fromDate: '2026-01-01', toDate: null, reason: 'r', ...x });

test('১. % আর নির্দিষ্ট টাকার ছাড় একসাথে', () => {
  const r = applyConcessions({ gross: 1000, headId: 'h', on: '2026-06-01', studentDiscountPct: 0, applyStudentDiscount: false,
    concessions: [c({ value: 50, reason: 'এতিম' }), c({ mode: 'fixed', value: 100, reason: 'সহোদর' })] });
  assert.equal(r.net, 400);
  assert.equal(r.concession, 600);
  assert.deepEqual(r.reasons, ['এতিম', 'সহোদর']);
});

test('২. অন্য খাতের ও মেয়াদোত্তীর্ণ ছাড় বাদ', () => {
  const r = applyConcessions({ gross: 1000, headId: 'h', on: '2026-06-01', studentDiscountPct: 0, applyStudentDiscount: false,
    concessions: [c({ headId: 'other', value: 50 }), c({ value: 20, toDate: '2026-05-31' }), c({ value: 10, fromDate: '2026-07-01' })] });
  assert.equal(r.net, 1000);
});

test('৩. শিক্ষার্থীর সাধারণ ছাড় % যোগ হয়, ১০০%-এর বেশি নয়, ঋণাত্মক নয়', () => {
  const r = applyConcessions({ gross: 800, headId: 'h', on: '2026-06-01', studentDiscountPct: 25, applyStudentDiscount: true, concessions: [] });
  assert.equal(r.net, 600);
  const full = applyConcessions({ gross: 800, headId: 'h', on: '2026-06-01', studentDiscountPct: 60, applyStudentDiscount: true,
    concessions: [c({ value: 70 }), c({ mode: 'fixed', value: 50 })] });
  assert.equal(full.net, 0);
});

test('৪. সময়কাল ও শেষ তারিখ (ফেব্রুয়ারিতে ৩০ তারিখ → ২৮)', () => {
  assert.deepEqual(periodFor('monthly', 2026, 2, 30), { period: '2026-02', suffix: 'ফেব্রুয়ারি ২০২৬', dueDate: '2026-02-28' });
  assert.equal(periodFor('yearly', 2026, 1, 15).period, '2026');
  assert.equal(periodFor('once', 2026, 3, 5).dueDate, '2026-03-05');
});

test('৫. বিলম্ব ফি: শেষ তারিখ + ছাড়ের দিন পেরোলে', () => {
  assert.equal(fineApplies('2026-03-10', 5, '2026-03-15'), false);
  assert.equal(fineApplies('2026-03-10', 5, '2026-03-16'), true);
  assert.equal(fineApplies('2026-03-10', 0, '2026-03-10'), false);
});

test('৬. বকেয়ার বয়স', () => {
  assert.equal(agingBucket('2026-03-10', '2026-03-10'), 'current');
  assert.equal(agingBucket('2026-03-10', '2026-04-09'), 'd30');
  assert.equal(agingBucket('2026-03-10', '2026-04-10'), 'd60');
  assert.equal(agingBucket('2026-01-01', '2026-12-31'), 'd90p');
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
});

test('৭. ক্যাশ বুকের চলমান ব্যালান্স (তারিখ ও সময়ে সাজানো)', () => {
  const r = runningBalance(1000, [
    { date: '2026-03-02', amount: -300, kind: 'exp', text: 'বিল' },
    { date: '2026-03-01', amount: 500, at: 2, kind: 'fee', text: 'ফি' },
    { date: '2026-03-01', amount: 200, at: 1, kind: 'fee', text: 'ফি' },
  ]);
  assert.deepEqual(r.map((x) => x.balance), [1200, 1700, 1400]);
});

test('৮. বেতন: ভাতা, বোনাস, কর্তন', () => {
  const s = salaryOf(20000, [{ label: 'বাড়িভাড়া', amount: 5000 }], [{ label: 'অগ্রিম', amount: 2000 }], 1000);
  assert.deepEqual(s, { gross: 26000, deduct: 2000, net: 24000 });
});

test('৯. ভাতার লাইন পড়া (বাংলা অঙ্ক সহ)', () => {
  assert.deepEqual(parseLines('বাড়িভাড়া ৩০০০\nচিকিৎসা ভাতা: 500'), [{ label: 'বাড়িভাড়া', amount: 3000 }, { label: 'চিকিৎসা ভাতা', amount: 500 }]);
  assert.throws(() => parseLines('শুধু নাম'));
});

test('১০. টাকা পড়া ও খাত চেনা', () => {
  assert.equal(parseTaka('১,২০০'), 1200);
  assert.equal(parseTaka(''), null);
  assert.ok(Number.isNaN(parseTaka('abc')));
  const heads = new Map([['abc', 'সেশন ফি']]);
  assert.equal(sourceOf('fh:abc:2026', 'other', heads).label, 'সেশন ফি');
  assert.equal(sourceOf('tuition-2026-03', 'tuition', heads).key, 'tuition');
  assert.equal(sourceOf('fine:xyz', 'other', heads).label, 'বিলম্ব ফি');
  assert.equal(sourceOf('adm-1', 'admission', heads).label, 'ভর্তি ফি');
});

test('১১. কথায় টাকা', () => {
  assert.equal(BN_WORDS_COUNT, 100);
  assert.equal(takaInWords(0), 'শূন্য টাকা মাত্র');
  assert.equal(takaInWords(125350), 'এক লক্ষ পঁচিশ হাজার তিনশত পঞ্চাশ টাকা মাত্র');
  assert.equal(takaInWords(1005), 'এক হাজার পাঁচ টাকা মাত্র');
  assert.equal(takaInWords(23400000), 'দুই কোটি চৌত্রিশ লক্ষ টাকা মাত্র');
  assert.equal(takaInWords(99), 'নিরানব্বই টাকা মাত্র');
});

console.log(`\nসব ${n}টি পরীক্ষা পাস করেছে।`);
