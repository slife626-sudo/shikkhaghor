import assert from 'node:assert/strict';
import { allocate, pickedFirst } from '../src/lib/allocate';

const A = { id: 'a', amount: 1000, paid: 400 }, B = { id: 'b', amount: 500, paid: 0 }, C = { id: 'c', amount: 300, paid: 300 };
// পুরোনোটা আগে ভরে
assert.deepEqual(allocate([A, B], 700), { lines: [{ invoiceId: 'a', amount: 600 }, { invoiceId: 'b', amount: 100 }], left: 0 });
// বকেয়ার চেয়ে বেশি এলে বাড়তিটা left-এ আসে, হারায় না
assert.deepEqual(allocate([A], 1000), { lines: [{ invoiceId: 'a', amount: 600 }], left: 400 });
assert.deepEqual(allocate([C], 100), { lines: [], left: 100 });
for (const n of [1, 599, 600, 601, 1100, 5000]) {
  const r = allocate([C, A, B], n);
  assert.equal(r.lines.reduce((s, l) => s + l.amount, 0) + r.left, n);
}
// বাছাই করাটা আগে, বাকিদের ক্রম ঠিক থাকে
assert.deepEqual(pickedFirst([A, B, C], ['c']).map((i) => i.id), ['c', 'a', 'b']);
console.log('allocate ok');
