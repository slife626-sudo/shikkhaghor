/**
 * ফলাফল ইঞ্জিনের পরীক্ষা — ডেটাবেস লাগে না।
 * চালান: npx tsx scripts/test-result-engine.ts
 */
import assert from 'node:assert/strict';
import {
  combineClass, computeClass, computeStudent, letterForGpa, parsePasted, parseScale, promotionOf,
  SCALE_PRESETS, type EngineSettings, type EngineStudent, type EngineSubject,
} from '../src/lib/result-engine';

const st: EngineSettings = {
  scale: SCALE_PRESETS.bd5.scale, passPct: 33, componentPass: true, optionalBonus: 2, graceMax: 0, graceSubjects: 0,
};
const plain = (id: string, kind: EngineSubject['kind'] = 'compulsory', full = 100): EngineSubject =>
  ({ subjectId: id, name: id, kind, full, pass: null, components: [] });
const cqmcq = (id: string): EngineSubject => ({
  subjectId: id, name: id, kind: 'compulsory', full: 100, pass: null,
  components: [{ key: 'cq', label: 'CQ', full: 70, pass: 23 }, { key: 'mcq', label: 'MCQ', full: 30, pass: 10 }],
});
const stu = (marks: Record<string, number | 'AB' | null>, extra: Partial<EngineStudent> = {}): EngineStudent => ({
  id: extra.id ?? 's1', roll: extra.roll ?? 1, sectionId: extra.sectionId ?? 'A', fourthChoice: extra.fourthChoice ?? null,
  entries: Object.entries(marks).map(([k, v]) => {
    const [subjectId, component = 'total'] = k.split('.');
    return { subjectId, component, marks: v === 'AB' ? null : v, absent: v === 'AB' };
  }),
});

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log('✓', name); };

test('১. সব বিষয়ে পাস', () => {
  const r = computeStudent([plain('bn'), plain('en'), plain('math')], st, stu({ bn: 85, en: 72, math: 65 }));
  assert.equal(r.status, 'passed');
  assert.equal(r.gpa, round((5 + 4 + 3.5) / 3));
  assert.equal(r.letter, 'A');
  assert.equal(r.total, 222);
});

test('২. একটা আবশ্যিক বিষয়ে F → GPA ০', () => {
  const r = computeStudent([plain('bn'), plain('en')], st, stu({ bn: 95, en: 20 }));
  assert.equal(r.status, 'failed');
  assert.equal(r.gpa, 0);
  assert.equal(r.letter, 'F');
  assert.equal(r.failedCount, 1);
});

test('৩. ৪র্থ বিষয়ের বোনাস (২-এর বেশি অংশ যোগ হয়)', () => {
  const subs = [plain('bn'), plain('en'), plain('agri', 'optional')];
  const r = computeStudent(subs, st, stu({ bn: 75, en: 75, agri: 85 })); // 4,4 + (5-2)=3 → 11/2
  assert.equal(r.gpa, 5);
  assert.equal(r.gpaPlain, 4);
  const r2 = computeStudent(subs, st, stu({ bn: 75, en: 75, agri: 45 })); // C=2 → বোনাস ০
  assert.equal(r2.gpa, 4);
});

test('৪. GPA সর্বোচ্চ ৫.০০-এর বেশি হয় না', () => {
  const r = computeStudent([plain('bn'), plain('en'), plain('hm', 'optional')], st, stu({ bn: 90, en: 90, hm: 95 }));
  assert.equal(r.gpa, 5);
});

test('৫. ৪র্থ বিষয়ে ফেল করলেও উত্তীর্ণ', () => {
  const r = computeStudent([plain('bn'), plain('hm', 'optional')], st, stu({ bn: 80, hm: 10 }));
  assert.equal(r.status, 'passed');
  assert.equal(r.gpa, 5);
});

test('৬. অংশে আলাদা পাস: মোটে পাস কিন্তু MCQ-তে ফেল', () => {
  const r = computeStudent([cqmcq('phy')], st, stu({ 'phy.cq': 60, 'phy.mcq': 8 }));
  assert.equal(r.detail[0].total, 68);
  assert.equal(r.detail[0].passed, false);
  assert.equal(r.status, 'failed');
  const off = computeStudent([cqmcq('phy')], { ...st, componentPass: false }, stu({ 'phy.cq': 60, 'phy.mcq': 8 }));
  assert.equal(off.status, 'passed');
});

test('৭. অনুপস্থিত (AB) = ০ ও ফেল; নম্বর বাকি = অসম্পূর্ণ', () => {
  const ab = computeStudent([plain('bn'), plain('en')], st, stu({ bn: 80, en: 'AB' }));
  assert.equal(ab.status, 'failed');
  assert.equal(ab.detail[1].absent, true);
  const miss = computeStudent([plain('bn'), plain('en')], st, stu({ bn: 80 }));
  assert.equal(miss.status, 'incomplete');
  assert.equal(miss.gpa, null);
});

test('৮. গ্রেস নম্বর — সীমার মধ্যে, কম লাগে এমন বিষয় আগে', () => {
  const g = { ...st, graceMax: 3, graceSubjects: 1 };
  const r = computeStudent([plain('bn'), plain('en'), plain('math')], g, stu({ bn: 31, en: 32, math: 70 }));
  // en-এ ১ লাগে (আগে পায়), bn-এ ২ লাগে কিন্তু একটার বেশি বিষয়ে নয় → তবু ফেল
  assert.equal(r.detail[1].grace, 1);
  assert.equal(r.detail[1].total, 33);
  assert.equal(r.status, 'failed');
  const r2 = computeStudent([plain('bn'), plain('en')], { ...g, graceSubjects: 2 }, stu({ bn: 31, en: 32 }));
  assert.equal(r2.status, 'passed');
  assert.equal(r2.graceUsed, 3);
  const r3 = computeStudent([plain('bn')], g, stu({ bn: 29 })); // ৪ লাগে > ৩
  assert.equal(r3.status, 'failed');
});

test('৯. মেধাক্রম: সমান GPA ও মোট নম্বরে একই স্থান, শাখাভিত্তিকও', () => {
  const subs = [plain('bn')];
  const res = computeClass(subs, st, [
    stu({ bn: 90 }, { id: 'a', roll: 1, sectionId: 'A' }),
    stu({ bn: 90 }, { id: 'b', roll: 2, sectionId: 'B' }),
    stu({ bn: 85 }, { id: 'c', roll: 3, sectionId: 'A' }),
    stu({ bn: 10 }, { id: 'd', roll: 4, sectionId: 'A' }),
    stu({}, { id: 'e', roll: 5, sectionId: 'A' }),
  ]);
  const m = Object.fromEntries(res.map((r) => [r.studentId, [r.meritClass, r.meritSection]]));
  assert.deepEqual(m.a, [1, 1]);
  assert.deepEqual(m.b, [1, 1]);
  assert.deepEqual(m.c, [3, 2]);
  assert.deepEqual(m.d, [4, 3]);
  assert.deepEqual(m.e, [null, null]);
});

test('১০. কয়েকটা ঐচ্ছিক বিষয় — শিক্ষার্থী যেটা বেছেছে শুধু সেটা', () => {
  const subs = [plain('bn'), plain('hm', 'optional'), plain('agri', 'optional')];
  const r = computeStudent(subs, st, stu({ bn: 80, agri: 90 }, { fourthChoice: 'agri' }));
  assert.deepEqual(r.detail.map((d) => d.subjectId), ['bn', 'agri']);
  assert.equal(r.status, 'passed');
  const none = computeStudent(subs, st, stu({ bn: 80 }));
  assert.deepEqual(none.detail.map((d) => d.subjectId), ['bn']);
});

test('১১. GPA-বহির্ভূত বিষয় GPA-তে প্রভাব ফেলে না', () => {
  const r = computeStudent([plain('bn'), plain('pe', 'non_gpa')], st, stu({ bn: 80, pe: 10 }));
  assert.equal(r.status, 'passed');
  assert.equal(r.gpa, 5);
  assert.equal(r.detail[1].letter, 'F');
});

test('১২. সম্মিলিত ফল: অর্ধবার্ষিক ৩০% + বার্ষিক ৭০%', () => {
  const subs = [plain('bn'), plain('en')];
  const half = computeClass(subs, st, [stu({ bn: 60, en: 40 })]);
  const fin = computeClass(subs, st, [stu({ bn: 90, en: 30 })]);
  const map = (rs: typeof half) => new Map(rs.map((r) => [r.studentId, r.detail]));
  const [c] = combineClass([{ weight: 30, detail: map(half) }, { weight: 70, detail: map(fin) }], st, [{ id: 's1', roll: 1, sectionId: 'A' }]);
  assert.equal(c.detail[0].total, 81); // .3*60 + .7*90
  assert.equal(c.detail[1].total, 33); // .3*40 + .7*30
  assert.equal(c.status, 'passed');
  assert.equal(promotionOf(c, 0), 'promoted');
});

test('১৩. শর্তসাপেক্ষে উত্তীর্ণ', () => {
  const r = computeStudent([plain('bn'), plain('en'), plain('math')], st, stu({ bn: 80, en: 20, math: 70 }));
  assert.equal(promotionOf(r, 1), 'conditional');
  assert.equal(promotionOf(r, 0), 'detained');
});

test('১৪. গ্রেড স্কেল পড়া ও ভুল ধরা', () => {
  const s = parseScale('৮০ A+ ৫\n70 A 4\n0 F 0');
  assert.equal(s.length, 3);
  assert.equal(letterForGpa(s, 4.5), 'A');
  assert.throws(() => parseScale('80 A+ 5\n33 D 1'), /০%/);
  assert.throws(() => parseScale('80 A+ 3\n70 A 4\n0 F 0'), /পয়েন্ট কম/);
  const q = parseScale('80 মুমতায 4\n65 জায়্যিদ জিদ্দান 3\n0 রাসিব 0');
  assert.equal(q[1].letter, 'জায়্যিদ জিদ্দান');
});

test('১৫. Excel থেকে পেস্ট', () => {
  const { rows, errors } = parsePasted('রোল\tCQ\tMCQ\n১\t৫৫\t২২\n2\tAB\t-\n3,40.5,20\nx\t1', 2);
  assert.deepEqual(rows, [{ roll: 1, values: [55, 22] }, { roll: 2, values: ['AB', null] }, { roll: 3, values: [40.5, 20] }]);
  assert.equal(errors.length, 1);
});

test('১৬. ইউনিভার্সিটি স্কেল ও ভগ্নাংশ নম্বর', () => {
  const u = { ...st, scale: SCALE_PRESETS.ugc4.scale, passPct: 40 };
  const r = computeStudent([plain('a'), plain('b')], u, stu({ a: 77.5, b: 66 }));
  assert.equal(r.gpa, round((3.75 + 3.25) / 2));
  assert.equal(r.letter, 'A-');
});

function round(x: number) { return Math.round((x + 1e-9) * 100) / 100; }
console.log(`\nসব ${n}টি পরীক্ষা পাস করেছে।`);
