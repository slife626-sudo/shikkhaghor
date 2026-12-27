/** লেনদেন সম্পাদনা ও অনুমতির পরীক্ষা — চালান: npx tsx scripts/test-fin-edit.ts */
import assert from 'node:assert/strict';
import { getConfig } from '../src/lib/config';
import { changeText, cleanReason, diff, safeBack, unvoidProblems } from '../src/lib/fin-edit-engine';
import { allowed, effectiveOwners, isOwner } from '../src/lib/perms';

// ---- পরিবর্তন খোঁজা
const ch = diff({ amount: 500, note: null, method: 'ক্যাশ', entryDate: '2026-12-01' }, { amount: 600, note: '', method: 'ক্যাশ', entryDate: '2026-12-02' }, { amount: 'টাকা', entryDate: 'তারিখ' });
assert.deepEqual(ch, [{ field: 'টাকা', from: 500, to: 600 }, { field: 'তারিখ', from: '2026-12-01', to: '2026-12-02' }]); // ফাঁকা নোট = null, বদল নয়
assert.equal(changeText(ch), 'টাকা: ৳500 → ৳600; তারিখ: 2026-12-01 → 2026-12-02');
assert.equal(diff({ a: 'x' }, { a: ' x ' }, {}).length, 0);
assert.equal(cleanReason('  ভুল  এন্ট্রি '), 'ভুল এন্ট্রি');
assert.equal(cleanReason('না'), null);
assert.equal(safeBack('/admin/accounts?m=2026-12', '/x'), '/admin/accounts?m=2026-12');
assert.equal(safeBack('//evil.com', '/x'), '/x');
assert.equal(safeBack('https://evil.com', '/x'), '/x');
assert.equal(safeBack('/\\evil.com', '/x'), '/x');

// ---- বাতিল রসিদ ফেরত আনা যাবে কি না
const inv = new Map([['i1', { amount: 1200, paid: 0 }], ['i2', { amount: 500, paid: 400 }]]);
assert.deepEqual(unvoidProblems([{ invoiceId: 'i1', label: 'নভেম্বর', amount: 1200 }], inv), []);
assert.equal(unvoidProblems([{ invoiceId: 'i2', label: 'ডিসেম্বর', amount: 300 }], inv).length, 1);
assert.equal(unvoidProblems([{ invoiceId: 'zz', label: 'নেই', amount: 1 }], inv)[0], 'নেই — ইনভয়েসটি আর নেই');

// ---- মূল অ্যাডমিন
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
assert.deepEqual(effectiveOwners([], [A, B]), [A, B]);          // কেউ বাছাই নেই → সব অ্যাডমিন
assert.deepEqual(effectiveOwners([A], [A, B]), [A]);
assert.deepEqual(effectiveOwners([C], [A, B]), [A, B]);         // বাছাই করা জন আর অ্যাডমিন নন → কেউ আটকে থাকে না
assert.equal(isOwner({ role: 'accountant', userId: A }, [A], [A]), false);
assert.equal(isOwner({ role: 'teacher', userId: C, platform: true }, [A], [A]), true);

// ---- অনুমতি
const d = getConfig({});
assert.deepEqual(d.perms, { owners: [], finEdit: 'owners', finVoid: 'owners', otherDelete: 'admins', approve: 'owners' });
const cfg = getConfig({ config: { perms: { owners: [A, 'bad-id'], finEdit: 'staff', finVoid: 'owners', otherDelete: 'staff' as never } } });
assert.deepEqual(cfg.perms.owners, [A]);                         // ভুল id বাদ
assert.equal(cfg.perms.otherDelete, 'admins');                   // হিসাবরক্ষক কখনো অন্যান্য মুছতে পারেন না
const admins = [A, B];
assert.equal(allowed(cfg, { role: 'accountant', userId: C }, 'finEdit', admins), true);
assert.equal(allowed(cfg, { role: 'accountant', userId: C }, 'finVoid', admins), false);
assert.equal(allowed(cfg, { role: 'admin', userId: B }, 'finVoid', admins), false);  // B মূল অ্যাডমিন নন
assert.equal(allowed(cfg, { role: 'admin', userId: A }, 'finVoid', admins), true);
assert.equal(allowed(cfg, { role: 'teacher', userId: C }, 'finEdit', admins), false);
assert.equal(allowed(d, { role: 'admin', userId: B }, 'finVoid', admins), true);    // ডিফল্টে সব অ্যাডমিন = মূল অ্যাডমিন
assert.equal(allowed(d, { role: 'accountant', userId: C }, 'finEdit', admins), false);
console.log('সব পরীক্ষা পাস করেছে।');
