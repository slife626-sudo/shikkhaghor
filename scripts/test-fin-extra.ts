/** ভাউচারের লাইন, WhatsApp শেয়ার ও "সব লেনদেন"-এর পরীক্ষা — চালান: npx tsx scripts/test-fin-extra.ts */
import assert from 'node:assert/strict';
import { getConfig, pathEnabled } from '../src/lib/config';
import { cleanLines, linesTotal, needsLines } from '../src/lib/fin-lines';
import { docFileName, shareText, waNumber, type ShareDoc } from '../src/lib/share-doc';
import { filterTx, parseFilter, txTotals, type Tx } from '../src/lib/transactions-engine';
import { quickFor } from '../src/lib/quick';

// ---- লাইন
const l = cleanLines(JSON.stringify([{ label: ' খাতা ', qty: '১০টি', amount: '৫০০' }, { label: '', qty: '', amount: '' }, { label: 'কলম', qty: '', amount: '1,200' }]));
assert.deepEqual(l, [{ label: 'খাতা', qty: '১০টি', amount: 500 }, { label: 'কলম', qty: '', amount: 1200 }]);
assert.equal(linesTotal(l), 1700);
assert.equal(needsLines(l), true);
assert.equal(needsLines([{ label: 'বিদ্যুৎ বিল', qty: '', amount: 900 }]), false);
assert.throws(() => cleanLines('[{"label":"x","amount":"0"}]'), /টাকা সঠিক নয়/);
assert.throws(() => cleanLines('[{"label":"","amount":"10"}]'), /বিবরণ/);
assert.deepEqual(cleanLines('[]'), []);

// ---- WhatsApp নম্বর
assert.equal(waNumber('01711-000000'), '8801711000000');
assert.equal(waNumber('+880 1711 000000'), '8801711000000');
assert.equal(waNumber('০১৭১১০০০০০০'), '8801711000000');
assert.equal(waNumber('1711000000'), '8801711000000');
assert.equal(waNumber('0171100'), null);
assert.equal(waNumber(null), null);
const doc: ShareDoc = { title: 'মানি রসিদ', org: 'তুয়ূরুল জান্নাহ একাডেমি', orgLine: '', no: 'R-2026-00012', date: '১৪ ডিসেম্বর ২০২৬', party: [['শিক্ষার্থী', 'আব্দুল্লাহ']], rows: [], totalLabel: 'মোট', total: '৳১,২০০', notes: [], color: '#0f6b4f' };
const t = shareText(doc, 'https://x.test/r/p/1/abc');
assert.ok(t.includes('*তুয়ূরুল জান্নাহ একাডেমি*') && t.includes('শিক্ষার্থী: আব্দুল্লাহ') && t.endsWith('https://x.test/r/p/1/abc'));
assert.ok(!shareText({ ...doc, stamp: 'বাতিল' }).includes('দেখুন'));
assert.equal(docFileName(doc), 'মানি-রসিদ-R-2026-00012.png');

// ---- সব লেনদেন
const f = parseFilter({}, '2026-12-14');
assert.deepEqual(f, { from: '2026-12-01', to: '2026-12-14', kind: '', method: '', q: '' });
assert.deepEqual(parseFilter({ from: '2026-12-20', to: '2026-12-01', k: 'zz' }, '2026-12-14').from, '2026-12-01'); // উল্টো তারিখ ঠিক হয়
const tx = (o: Partial<Tx>): Tx => ({ date: '2026-12-05', at: 0, kind: 'fee', title: '', party: '', ref: '', category: '', method: 'ক্যাশ', inAmt: 0, outAmt: 0, by: '', note: '', ...o });
const rows = [tx({ kind: 'fee', inAmt: 1200, party: 'আব্দুল্লাহ', ref: 'R-1' }), tx({ kind: 'expense', outAmt: 900, category: 'বিদ্যুৎ বিল', date: '2026-12-07', method: 'বিকাশ' }), tx({ kind: 'transfer', moved: 5000 }), tx({ kind: 'bill', inAmt: 3000, party: 'রহমান স্টোর' })];
const s = txTotals(filterTx(rows, f));
assert.deepEqual([s.inAmt, s.outAmt, s.net, s.count], [4200, 900, 3300, 4]);
assert.equal(filterTx(rows, { ...f, kind: 'out' }).length, 1);
assert.equal(filterTx(rows, { ...f, method: 'বিকাশ' })[0].category, 'বিদ্যুৎ বিল');
assert.equal(filterTx(rows, { ...f, q: 'রহমান' })[0].kind, 'bill');
assert.equal(filterTx(rows, f)[0].date, '2026-12-07'); // নতুন আগে

// ---- কনফিগ
const d = getConfig({});
assert.deepEqual(d.finance, { voucherLines: true, voucherPhoto: true, approval: 'off' });
assert.deepEqual(d.share, { whatsapp: true, publicLink: true });
assert.equal(getConfig({ config: { finance: { approval: 'bad' as never } } }).finance.approval, 'off');
assert.equal(pathEnabled(getConfig({ config: { modules: { bills: false } } }), '/finance/bills'), false);
assert.equal(pathEnabled(getConfig({ config: { modules: { bills: false } } }), '/finance/cashbook'), true);
// ---- ড্যাশবোর্ডের দ্রুত কাজ
assert.deepEqual(quickFor('admin', d).map((q) => q.key), ['fee', 'attendance', 'marks', 'admit', 'voucher', 'notice']);
assert.deepEqual(quickFor('accountant', d).map((q) => q.key), ['fee', 'voucher']);
assert.deepEqual(quickFor('teacher', d).map((q) => q.key), ['attendance', 'marks']);
assert.deepEqual(quickFor('admin', getConfig({ config: { dashboard: { quick: ['bill', 'nope', 'fee'] }, modules: { bills: false } } })).map((q) => q.key), ['fee']);
console.log('সব পরীক্ষা পাস করেছে।');
