/* সনদপত্রের হিসাব — npx tsx scripts/test-certificate.ts */
import assert from 'node:assert/strict';
import { blanks, DEFAULT_TEMPLATES, renderTemplate, serialOf, verifyCode } from '../src/lib/certificate';

const b = renderTemplate(DEFAULT_TEMPLATES.attestation, { name: 'নুসরাত', father: 'মোসিউর রহমান', class: 'শিশু শ্রেণি', inst: 'তুয়ূরুল জান্নাহ' });
assert.ok(b.includes('নুসরাত') && b.includes('মোসিউর রহমান') && b.includes('তুয়ূরুল জান্নাহ-এর শিশু শ্রেণি'));
assert.ok(blanks(b) > 0, 'মাতার নাম ইত্যাদি ফাঁকা');
assert.equal(renderTemplate('{name} {unknown}', { name: 'ক' }), 'ক {unknown}', 'অচেনা ঘর অক্ষত');
assert.equal(renderTemplate('{name}', { name: '  ' }), '………');
assert.equal(serialOf('transfer', 2026, 7), 'TC-2026-0007');
assert.equal(serialOf('testimonial', 2027, 1234), 'PC-2027-1234');
const c = verifyCode();
assert.equal(c.length, 10);
assert.ok(/^[A-Z2-9]+$/.test(c) && !/[01IO]/.test(c));
console.log('certificate: সব ঠিক আছে');

// ফলাফল সনদ
import { bnOrdinal as ord, DEFAULT_TEMPLATES as DT, renderTemplate as rt, usesResult as ur } from '../src/lib/certificate';
if (ord(1) !== '১ম' || ord(2) !== '২য়' || ord(4) !== '৪র্থ' || ord(6) !== '৬ষ্ঠ' || ord(10) !== '১০ম' || ord(11) !== '১১তম' || ord(23) !== '২৩তম') throw new Error('ordinal');
const rb = rt(DT.result, { name: 'ক', father: 'খ', mother: 'গ', inst: 'ঘ', class: '৫ম', section: 'ক', roll: '১', id: '২', session: '২০২৬', exam: 'বার্ষিক পরীক্ষা', marks: '৮৫০ / ১০০০', gpa: '৫.০০', grade: 'A+', merit: '১ম' });
if (rb.includes('………') || !rb.includes('GPA ৫.০০ (গ্রেড A+)') || !rb.includes('১ম স্থান')) throw new Error('result template');
if (!ur('result') || !ur('testimonial') || ur('transfer')) throw new Error('usesResult');
console.log('result certificate: ঠিক আছে');
