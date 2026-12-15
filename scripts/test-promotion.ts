/* বর্ষ সমাপনীর হিসাব — npx tsx scripts/test-promotion.ts */
import assert from 'node:assert/strict';
import { defaultTarget, GRADUATE, nextYearName, plan, targetSection, type PAction, type PClass, type PStudent } from '../src/lib/promotion';

const C = (id: string, name: string, sortOrder: number, secs = ['ক']): PClass =>
  ({ id, name, sortOrder, sections: secs.map((s) => ({ id: `${id}-${s}`, name: s })) });
const cls = [C('c1', 'ইবতেদায়ি ১ম', 1, ['ক', 'খ']), C('c2', 'ইবতেদায়ি ২য়', 2, ['ক', 'খ']), C('c3', 'দাখিল ১০ম', 3, ['খ']), C('c4', 'আলিম ১ম', 4), C('h', 'হিফজ বিভাগ', 9)];

// পরের শ্রেণি
assert.equal(defaultTarget(cls, cls[0], new Set()), 'c2');
assert.equal(defaultTarget(cls, cls[3], new Set()), GRADUATE, 'শেষ শ্রেণির পর হিফজ নয়, বিদায়');
assert.equal(defaultTarget(cls, cls[4], new Set()), 'h', 'হিফজ একই শ্রেণিতে');
assert.equal(defaultTarget(cls, cls[0], new Set(['c2'])), 'c3', 'নিষ্ক্রিয় শ্রেণি বাদ');
assert.equal(defaultTarget(cls, cls[0], new Set(), { c1: 'c4' }), 'c4', 'আগে সেভ করা ধারা');
assert.equal(defaultTarget(cls, cls[0], new Set(), { c1: 'deleted' }), 'c2', 'মুছে যাওয়া শ্রেণি উপেক্ষা');

// শাখা
assert.equal(targetSection(cls[0], 'c1-খ', cls[1])!.id, 'c2-খ');
assert.equal(targetSection(cls[1], 'c2-ক', cls[2])!.id, 'c3-খ', 'একই নামের শাখা না থাকলে প্রথমটা');

const S = (id: string, classId: string, sec: string, roll: number, merit: number | null = null): PStudent => ({ id, classId, sectionId: `${classId}-${sec}`, roll, merit });
const stu = [
  S('a', 'c1', 'ক', 1, 3), S('b', 'c1', 'ক', 2, 1), S('c', 'c1', 'খ', 1, 2), S('d', 'c1', 'ক', 3, null),
  S('e', 'c2', 'ক', 1), S('f', 'c2', 'ক', 2), S('g', 'c4', 'ক', 1), S('h1', 'h', 'ক', 1), S('x', 'c2', 'খ', 1),
];
const targets = new Map([['c1', 'c2'], ['c2', 'c3'], ['c3', 'c4'], ['c4', GRADUATE], ['h', 'h']]);
const actions = new Map<string, PAction>([['f', 'retain'], ['x', 'left']]);

const old = plan(cls, stu, actions, targets, 'old');
assert.deepEqual(old.errors, []);
const by = new Map(old.moves.map((m) => [m.id, m]));
// c1-ক থেকে a,b,d → c2-ক; সেখানে f একই শ্রেণিতে (শেষে)
assert.deepEqual(['a', 'b', 'd', 'f'].map((id) => [by.get(id)!.sectionId, by.get(id)!.roll]), [['c2-ক', 1], ['c2-ক', 2], ['c2-ক', 3], ['c2-ক', 4]]);
assert.equal(by.get('f')!.outcome, 'retained');
assert.equal(by.get('c')!.sectionId, 'c2-খ');
assert.equal(by.get('e')!.sectionId, 'c3-খ');
assert.equal(by.get('h1')!.classId, 'h');
assert.deepEqual(old.graduated, ['g']);
assert.deepEqual(old.left, ['x']);

const merit = plan(cls, stu, actions, targets, 'merit');
const bm = new Map(merit.moves.map((m) => [m.id, m.roll]));
assert.deepEqual(['b', 'a', 'd', 'f'].map((id) => bm.get(id)), [1, 2, 3, 4], 'মেধাক্রম, মেধা নেই শেষে, একই শ্রেণির শেষে');

// প্রতিটি শাখায় রোল অনন্য
for (const p of [old, merit]) {
  const seen = new Set(p.moves.map((m) => `${m.sectionId}|${m.roll}`));
  assert.equal(seen.size, p.moves.length);
}

// শাখা নেই
const bad = plan([...cls, C('z', 'নতুন', 5, [])], [S('q', 'c4', 'ক', 1)], new Map(), new Map([['c4', 'z']]), 'old');
assert.equal(bad.errors.length, 1);

// হাতে লেখা মেধাক্রম: একই সংখ্যা → আগের রোলের ক্রম; ফাঁকা → শেষে
const man = [S('m1', 'c1', 'ক', 1, 2), S('m2', 'c1', 'ক', 2, 1), S('m3', 'c1', 'ক', 3, 1), S('m4', 'c1', 'ক', 4, null)];
const mp = plan(cls, man, new Map(), targets, 'merit');
assert.deepEqual(['m2', 'm3', 'm1', 'm4'].map((id) => mp.moves.find((m) => m.id === id)!.roll), [1, 2, 3, 4]);

assert.equal(nextYearName('২০২৬'), '২০২৭');
assert.equal(nextYearName('2026'), '2027');
assert.equal(nextYearName('2026-27'), '2027-28');
assert.equal(nextYearName('২০২৬-২০২৭'), '২০২৭-২০২৮');
assert.equal(nextYearName('সেশন'), '');
console.log('promotion: সব ঠিক আছে');
