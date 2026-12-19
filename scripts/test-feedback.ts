import assert from 'node:assert/strict';
import { catLabel, cleanCat, cleanMessage, isFeedbackStatus } from '../src/lib/feedback';

assert.equal(cleanCat('fee'), 'fee');
assert.equal(cleanCat('<x>'), 'other');
assert.equal(catLabel('complaint'), 'অভিযোগ');
assert.equal(catLabel('zz'), 'অন্যান্য');
assert.deepEqual(cleanMessage('  ভালো  লাগছে\r\n\n\n\nধন্যবাদ সবাইকে  '), { ok: true, text: 'ভালো লাগছে\n\nধন্যবাদ সবাইকে' });
assert.equal(cleanMessage('ছোট').ok, false);
assert.equal(cleanMessage('x'.repeat(2001)).ok, false);
assert.equal(cleanMessage('দেখুন https://a.com https://b.com https://c.com https://d.com').ok, false);
assert.ok(isFeedbackStatus('seen') && !isFeedbackStatus('done'));
console.log('feedback ok');
