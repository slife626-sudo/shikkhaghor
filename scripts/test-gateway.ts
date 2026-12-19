import assert from 'node:assert/strict';
import { checkValidation, methodOf, newTranId, sslHost } from '../src/lib/gateway-core';

const row = { tranId: 'SGABC', amount: 1500 };
assert.deepEqual(checkValidation({ status: 'VALID', tran_id: 'SGABC', amount: '1500.00', currency: 'BDT' }, row), { ok: true });
assert.deepEqual(checkValidation({ status: 'VALIDATED', tran_id: 'SGABC', amount: 1500 }, row), { ok: true });
assert.equal(checkValidation({ status: 'FAILED', tran_id: 'SGABC', amount: 1500 }, row).ok, false);
assert.equal(checkValidation({ status: 'VALID', tran_id: 'OTHER', amount: 1500 }, row).ok, false);
assert.equal(checkValidation({ status: 'VALID', tran_id: 'SGABC', amount: '1499' }, row).ok, false);
assert.equal(checkValidation({ status: 'VALID', tran_id: 'SGABC', amount: 1500, currency_type: 'USD' }, row).ok, false);
assert.equal(checkValidation({}, row).ok, false);
const a = newTranId(1_700_000_000_000, () => 0.5), b = newTranId();
assert.ok(a.startsWith('SG') && a.length <= 30 && /^[A-Z0-9]+$/.test(a));
assert.notEqual(newTranId(), b);
assert.equal(methodOf('BKASH-BKash'), 'বিকাশ (অনলাইন)');
assert.equal(methodOf('NAGAD-Nagad'), 'নগদ (অনলাইন)');
assert.equal(methodOf('VISA-Dutch Bangla'), 'অনলাইন (কার্ড/ব্যাংক)');
assert.equal(sslHost(true), 'https://sandbox.sslcommerz.com');
console.log('gateway ok');
