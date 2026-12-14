/**
 * ভর্তির আবেদনের যাচাইয়ের পরীক্ষা — চালান: npx tsx scripts/test-admission.ts
 */
import assert from 'node:assert/strict';
import { addressText, admitAddress, ageOn, ageText, csvCell, DIVISIONS, parseApplication, phone11, sections } from '../src/lib/admission';

assert.equal(Object.keys(DIVISIONS).length, 8);
assert.equal(Object.values(DIVISIONS).flat().length, 64);
assert.equal(new Set(Object.values(DIVISIONS).flat()).size, 64);

assert.deepEqual(ageOn('2015-03-20', '2026-03-19'), { y: 10, m: 11 });
assert.deepEqual(ageOn('2015-03-20', '2026-03-20'), { y: 11, m: 0 });
assert.equal(ageOn('2015-02-31', '2026-01-01'), null);
assert.equal(ageOn('2030-01-01', '2026-01-01'), null);
assert.equal(ageText('2015-03-20', '2026-12-13'), '১১ বছর ৮ মাস');
assert.equal(phone11('+৮৮০১৭১২-৩৪৫৬৭৮'), '01712345678');

const base = {
  studentName: 'আব্দুল্লাহ', nameEn: 'abdullah al mamun', dob: '2016-05-10', gender: 'male', classId: 'c1', branch: 'বালক শাখা',
  fatherBn: 'মোঃ করিম', motherBn: 'রহিমা খাতুন', smsPhone: '০১৭১২৩৪৫৬৭৮', fatherNid: '১২৩৪৫৬৭৮৯০',
  perVillage: 'রাজপাড়া', perPost: 'বহরমপুর', perThana: 'রাজপাড়া', perDistrict: 'রাজশাহী', perDivision: 'রাজশাহী',
  preSame: 'yes', pledge: 'yes', hacker: 'x',
};
const opt = { today: '2026-12-13', branches: ['বালক শাখা', 'বালিকা শাখা'], classIds: ['c1'] };
const ok = parseApplication(base, opt);
assert.ok(ok.ok);
if (ok.ok) {
  assert.equal(ok.phone, '01712345678');
  assert.equal(ok.guardianName, 'মোঃ করিম');
  assert.equal(ok.data.nameEn, 'ABDULLAH AL MAMUN');
  assert.equal(ok.data.preDistrict, 'রাজশাহী');
  assert.equal(ok.data.fatherNid, '1234567890');
  assert.equal(ok.data.nationality, 'বাংলাদেশী');
  assert.equal('hacker' in ok.data, false);
  assert.match(addressText(ok.data, 'per'), /ডাকঘর: বহরমপুর/);
  const sec = sections(ok.data, { studentName: ok.studentName, className: 'ষষ্ঠ', phone: ok.phone, today: opt.today });
  assert.equal(sec[0].title, 'শিক্ষার্থীর তথ্য');
}
const bad = (patch: Record<string, string>, field: string) => {
  const r = parseApplication({ ...base, ...patch }, opt);
  assert.equal(r.ok, false, JSON.stringify(patch));
  if (!r.ok) assert.equal(r.field, field);
};
bad({ nameEn: 'আব্দুল্লাহ' }, 'nameEn');
bad({ dob: '2026-01-01' }, 'dob');
bad({ classId: 'c9' }, 'classId');
bad({ branch: '' }, 'branch');
bad({ perDistrict: 'ঢাকা' }, 'perDistrict');
bad({ smsPhone: '12345' }, 'smsPhone');
bad({ fatherNid: '123' }, 'fatherNid');
bad({ pledge: '' }, 'pledge');
bad({ birthReg: '12345' }, 'birthReg');
bad({ guardianIs: 'other' }, 'gName');
// পিতা না থাকলে অভিভাবক "অন্য কেউ" হয়ে যায়
bad({ orphan: 'father', fatherBn: '' }, 'gName');
const orphan = parseApplication({ ...base, orphan: 'father', fatherBn: '', gName: 'চাচা মিয়া', gRelation: 'চাচা' }, opt);
assert.ok(orphan.ok && orphan.guardianName === 'চাচা মিয়া');
// শাখা না থাকলে শাখা লাগে না
assert.ok(parseApplication({ ...base, branch: 'যা খুশি' }, { ...opt, branches: [] }).ok);

assert.equal(csvCell('=HYPERLINK()'), "'=HYPERLINK()");
assert.equal(csvCell('a,"b"'), '"a,""b"""');
// আবেদন থেকে ভর্তিতে ঠিকানা: বর্তমান, নইলে স্থায়ী
assert.equal(admitAddress({ perVillage: 'বহরমপুর', perDistrict: 'রাজশাহী', preSame: 'yes' }), 'বহরমপুর, জেলা: রাজশাহী');
assert.equal(admitAddress({ perVillage: 'ক', preVillage: 'খ', prePost: 'গ' }), 'খ, ডাকঘর: গ');
assert.equal(admitAddress({}), '');
console.log('সব পরীক্ষা পাস করেছে।');
