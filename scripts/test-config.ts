/** কনফিগারেশনের পরীক্ষা — চালান: npx tsx scripts/test-config.ts */
import assert from 'node:assert/strict';
import { activeClasses, appShortName, cleanExamTypes, DEFAULT_EXAM_TYPES, getConfig, moduleOfPath, pathEnabled, suggestExamName } from '../src/lib/config';
import { adminTabs, shortMark, visibleNav } from '../src/lib/admin-nav';

// কিছু সেভ না থাকলে আগের মতো সব চালু
const d = getConfig({}, 'alia');
assert.ok(Object.values(d.modules).every(Boolean));
assert.equal(d.examTypes.length, DEFAULT_EXAM_TYPES.length);
assert.equal(d.result.preset, 'bd5');
assert.equal(getConfig({}, 'qawmi').result.preset, 'qawmi');
assert.equal(getConfig(null).marksheet.sign1, 'শ্রেণি শিক্ষক');

// সেভ করা মান
const c = getConfig({ config: { modules: { hostel: false }, result: { passPct: 40, graceMax: 99 }, marksheet: { merit: false } } });
assert.equal(c.modules.hostel, false);
assert.equal(c.modules.hifz, true);
assert.equal(c.result.passPct, 40);
assert.equal(c.result.graceMax, 0); // সীমার বাইরে → ডিফল্ট
assert.equal(c.marksheet.merit, false);

// মেনুর লিংক
assert.equal(moduleOfPath('/finance/cashbook'), 'financeCenter');
assert.equal(moduleOfPath('/fees'), null);
assert.equal(moduleOfPath('/result-center/go/entry'), 'resultCenter');
assert.equal(pathEnabled(c, '/hostel'), false);
assert.equal(pathEnabled(c, '/students'), true);

// পরীক্ষার ধরন
const t = cleanExamTypes([{ key: 'ct', name: ' ক্লাস  টেস্ট ' }, { key: 'ct', name: 'আবার' }, { name: '' }, { key: 'b@d!', name: 'মাসিক', repeat: true }]);
assert.equal(t.length, 3);
assert.equal(t[0].name, 'ক্লাস টেস্ট');
assert.notEqual(t[1].key, 'ct');
assert.equal(t[2].key, 'bd');
assert.equal(suggestExamName(DEFAULT_EXAM_TYPES[0], '', 2), 'ক্লাস টেস্ট ৩');
assert.equal(suggestExamName(DEFAULT_EXAM_TYPES[1], '', 0), '১ম সাময়িক পরীক্ষা');
assert.equal(suggestExamName(DEFAULT_EXAM_TYPES[1], 'নিজের নাম', 0), 'নিজের নাম');
// সব ধরন মুছে ফেললে ডিফল্ট ফেরে
assert.equal(getConfig({ config: { examTypes: [] } }).examTypes.length, DEFAULT_EXAM_TYPES.length);
// কর্মচারী হাজিরা
assert.equal(d.staffAtt.maxAccuracy, 100);
assert.equal(d.staffAtt.leaveTypes.length, 3);
const sa = getConfig({ config: { staffAtt: { maxAccuracy: 5, deviceLock: false, leaveTypes: [{ name: 'বার্ষিক', days: '20', paid: true }, { name: 'বার্ষিক', days: 1 }, { name: 'বিনা বেতনে', days: '', paid: false }] as never } } });
assert.equal(sa.staffAtt.maxAccuracy, 100); // সীমার বাইরে → ডিফল্ট
assert.equal(sa.staffAtt.deviceLock, false);
assert.deepEqual(sa.staffAtt.leaveTypes, [{ name: 'বার্ষিক', days: 20, paid: true }, { name: 'বিনা বেতনে', days: null, paid: false }]);
assert.equal(moduleOfPath('/staff-attendance/register'), 'staffAttendance');
// মোবাইল অ্যাপ — ডিফল্ট সব চালু, ভুল মান উপেক্ষা
assert.deepEqual(d.mobile, { pwa: true, installPrompt: true, siteTabs: true, adminTabs: true, portalTabs: true, shortName: '' });
const mo = getConfig({ config: { mobile: { pwa: false, adminTabs: 'no' as never, shortName: '  তুয়ূরুল জান্নাহ  ' } } }).mobile;
assert.equal(mo.pwa, false); assert.equal(mo.adminTabs, true); assert.equal(mo.shortName, 'তুয়ূরুল জান্নাহ');
assert.equal(appShortName('তুয়ূরুল জান্নাহ একাডেমি, রাজশাহী'), 'তুয়ূরুল জান্নাহ');
assert.equal(appShortName('অনেক বড় নামের প্রতিষ্ঠানের নাম'), 'অনেক বড়');
assert.equal(appShortName('যেকোনো', 'নিজের নাম'), 'নিজের নাম');
// মোবাইল মেনু: ভূমিকা ও মডিউল অনুযায়ী
assert.deepEqual(adminTabs('admin', d).map((t) => t[1]), ['হোম', 'হাজিরা', 'শিক্ষার্থী', 'ফি']);
assert.deepEqual(adminTabs('accountant', d).map((t) => t[1]), ['হোম', 'শিক্ষার্থী', 'ফি', 'যাচাই']);
assert.deepEqual(adminTabs('teacher', getConfig({ config: { modules: { attendance: false } } })).map((t) => t[1]), ['হোম', 'শিক্ষার্থী', 'পরীক্ষা', 'নোটিশ']);
assert.ok(!visibleNav('teacher', d).some((g) => g.items.some((i) => i[0] === '/fees')));
assert.equal(shortMark('শিক্ষার্থী'), 'শি'); assert.equal(shortMark('— ক্যাশ বুক'), 'ক্যা'); assert.equal(shortMark('ফি ও বকেয়া'), 'ফি');
// নিষ্ক্রিয় শ্রেণি
const cl = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const ic = getConfig({ config: { inactiveClasses: ['b', 7 as never] } });
assert.deepEqual(ic.inactiveClasses, ['b']);
assert.deepEqual(activeClasses(cl, ic).map((x) => x.id), ['a', 'c']);
assert.deepEqual(activeClasses(cl, ic, 'b').map((x) => x.id), ['a', 'b', 'c']); // শিক্ষার্থীর এখনকার শ্রেণি থাকে
assert.deepEqual(getConfig({}).inactiveClasses, []);
console.log('সব পরীক্ষা পাস করেছে।');
