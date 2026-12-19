/* প্রশ্নপত্রের হিসাব — npx tsx scripts/test-qpaper.ts */
import assert from 'node:assert/strict';
import { answerKey, mcqSet, paperTotal, parseQuestion, sectionMarks, type McqBody } from '../src/lib/qpaper';

const f = (o: Record<string, string>) => (k: string) => o[k];

// MCQ যাচাই
assert.ok('error' in parseQuestion('mcq', f({ q: '', o0: 'a', o1: 'b', o2: 'c', o3: 'd', ans: '0' })));
assert.ok('error' in parseQuestion('mcq', f({ q: 'প্র', o0: 'a', o1: 'a', o2: 'c', o3: 'd', ans: '0' })), 'একই উত্তর');
assert.ok('error' in parseQuestion('mcq', f({ q: 'প্র', o0: 'a', o1: 'b', o2: 'c', o3: 'd' })), 'সঠিক উত্তর নেই');
const m = parseQuestion('mcq', f({ q: 'বাংলাদেশের রাজধানী?', o0: 'ঢাকা', o1: 'রাজশাহী', o2: 'খুলনা', o3: 'সিলেট', ans: '০' }));
assert.ok(!('error' in m) && (m.body as McqBody).ans === 0 && m.marks === 1);

// সৃজনশীল: নম্বর যোগ, বাংলা অঙ্ক
const c = parseQuestion('creative', f({ stem: 'উদ্দীপক', p0: 'ক', p1: 'খ', p2: 'গ', p3: 'ঘ', m0: '১', m1: '২', m2: '৩', m3: '৪' }));
assert.ok(!('error' in c) && c.marks === 10);
assert.ok('error' in parseQuestion('creative', f({ stem: 'উদ্দীপক', p0: 'ক', p1: '', p2: 'গ', p3: 'ঘ' })));
// আরবি লেখা অক্ষত থাকে
const ar = parseQuestion('short', f({ q: 'ما معنى قوله تعالى: بسم الله الرحمن الرحيم؟', marks: '২' }));
assert.ok(!('error' in ar) && ar.marks === 2 && 'q' in ar.body && ar.body.q.startsWith('ما'));

// বিভাগের নম্বর: যেকোনো ২টি → সবচেয়ে বেশি নম্বরের ২টি
assert.equal(sectionMarks({ id: 'a', kind: 'creative', title: '', answer: 2 }, [10, 10, 10]), 20);
assert.equal(sectionMarks({ id: 'a', kind: 'short', title: '', answer: 2 }, [2, 5, 3]), 8);
assert.equal(sectionMarks({ id: 'b', kind: 'mcq', title: '' }, [1, 1, 1]), 3);
assert.equal(paperTotal([{ id: 'a', kind: 'creative', title: '', answer: 1 }, { id: 'b', kind: 'mcq', title: '' }],
  [{ sectionId: 'a', marks: 10 }, { sectionId: 'a', marks: 10 }, { sectionId: 'b', marks: 1 }, { sectionId: 'b', marks: 1 }]), 12);

// MCQ সেট
const items = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, body: { q: `প্রশ্ন ${i}`, opts: [`a${i}`, `b${i}`, `c${i}`, `d${i}`], ans: i % 4 } }));
const s0 = mcqSet(items, 42, 0, true);
assert.deepEqual(s0.map((q) => q.id), items.map((i) => i.id), 'সেট ক — যেমন লেখা');
for (const setNo of [1, 2, 3]) {
  const s = mcqSet(items, 42, setNo, true);
  assert.equal(s.length, 12);
  assert.deepEqual([...s.map((q) => q.id)].sort(), [...items.map((i) => i.id)].sort(), 'সব প্রশ্ন আছে');
  for (const q of s) {
    const orig = items.find((i) => i.id === q.id)!.body;
    assert.equal(q.opts[q.ans], orig.opts[orig.ans], 'বিকল্প উল্টালেও সঠিক উত্তর ঠিক থাকে');
  }
  assert.deepEqual(s, mcqSet(items, 42, setNo, true), 'একই বীজে একই সেট');
}
assert.notDeepEqual(mcqSet(items, 42, 1, true).map((q) => q.id), mcqSet(items, 42, 2, true).map((q) => q.id), 'সেট খ আর গ আলাদা');
// "উপরের সবগুলো" থাকলে বিকল্পের ক্রম বদলায় না
const all = [{ id: 'x', body: { q: 'প্র', opts: ['ক', 'খ', 'গ', 'উপরের সবগুলো'], ans: 3 } }];
assert.deepEqual(mcqSet(all, 1, 2, true)[0].opts, all[0].body.opts);
assert.deepEqual(answerKey(s0).slice(0, 4).map((k) => k.letter), ['ক', 'খ', 'গ', 'ঘ']);
console.log('qpaper: সব ঠিক আছে');
