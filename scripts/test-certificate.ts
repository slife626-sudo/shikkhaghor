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
