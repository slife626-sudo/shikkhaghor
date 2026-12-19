import assert from 'node:assert/strict';
import { adminRest, helpFor, HELP } from '../src/lib/help';
import { ADMIN_NAV } from '../src/lib/admin-nav';

assert.equal(adminRest('/admin'), '');
assert.equal(adminRest('/admin/students/abc'), '/students/abc');
assert.equal(adminRest('/other/admin/exams/1/seats'), '/exams/1/seats');
assert.equal(adminRest('/portal'), null);
assert.equal(adminRest('/administration'), null);
assert.equal(helpFor('')?.title, 'ড্যাশবোর্ড');
assert.equal(helpFor('/students')?.title, 'শিক্ষার্থী তালিকা');
assert.equal(helpFor('/students/new')?.title, 'নতুন শিক্ষার্থী');
assert.equal(helpFor('/students/9f2c')?.title, 'শিক্ষার্থীর প্রোফাইল');
assert.equal(helpFor('/students/start')?.title, 'সিস্টেম শুরুর প্রস্তুতি');
assert.equal(helpFor('/exams/abc/seats')?.title, 'আসন বিন্যাস');
assert.equal(helpFor('/exams/abc/results')?.title, 'পরীক্ষা ও ফলাফল'); // কাছের মূল পাতা
assert.equal(helpFor('/finance/cashbook/')?.title, 'ক্যাশ বুক');
assert.equal(helpFor('/zzz'), null);
// মেনুর প্রতিটি পাতার সাহায্য আছে ('/v' বাইরের পাতা)
const missing = ADMIN_NAV.flatMap((g) => g.items.map(([h]) => h)).filter((h) => h !== '/v' && !h.startsWith('/result-center/go') && !(h in HELP));
assert.deepEqual(missing, []);
console.log('help ok');
