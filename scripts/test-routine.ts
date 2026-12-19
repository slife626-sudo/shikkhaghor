import assert from 'node:assert/strict';
import { bnTime, teacherClashes } from '../src/lib/routine';

const mine = [
  { sectionId: 'A', day: 0, period: 1, subjectId: 'x', teacherId: 'T1' },
  { sectionId: 'A', day: 0, period: 2, subjectId: 'y', teacherId: 'T2' },
];
const others = [
  { sectionId: 'B', day: 0, period: 1, subjectId: 'z', teacherId: 'T1' },
  { sectionId: 'B', day: 1, period: 1, subjectId: 'z', teacherId: 'T2' },
  { sectionId: 'C', day: 3, period: 3, subjectId: 'z', teacherId: 'T9' },
  { sectionId: 'D', day: 3, period: 3, subjectId: 'z', teacherId: 'T9' },
];
const c = teacherClashes(mine, others);
assert.equal(c.length, 1);
assert.deepEqual(c[0], { day: 0, period: 1, teacherId: 'T1', sectionIds: ['A', 'B'] });
assert.equal(teacherClashes([{ sectionId: 'A', day: 0, period: 1, subjectId: 'x', teacherId: null }], others).length, 0);
assert.equal(bnTime('13:45'), '১:৪৫');
assert.equal(bnTime('09:00'), '৯:০০');
console.log('routine ok');
