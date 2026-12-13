/**
 * ওয়েবসাইটের সহায়কগুলোর পরীক্ষা — চালান: npx tsx scripts/test-site.ts
 */
import assert from 'node:assert/strict';
import { mapSrc, mixHex, palette, parseEvents, parseYearly, splitLines } from '../src/lib/site';

assert.equal(mixHex('#000000', 255, 0.5), '#808080');
assert.equal(palette('bad').acc, '#0f6b4f');
assert.deepEqual(splitLines('দাখিল | ৬ষ্ঠ–১০ম | বর্ণনা\n\nআলিম|একাদশ', 3), [['দাখিল', '৬ষ্ঠ–১০ম', 'বর্ণনা'], ['আলিম', 'একাদশ', '']]);
assert.deepEqual(parseYearly('২০২৬ ৯৮\n2024 | 96%'), [{ year: 2024, pct: 96 }, { year: 2026, pct: 98 }]);
assert.throws(() => parseYearly('2026 120'));
assert.deepEqual(parseEvents('16/12/2026 | বিজয় দিবস\n2027-1-5 | ক্লাস শুরু'), [{ date: '2026-12-16', title: 'বিজয় দিবস' }, { date: '2027-01-05', title: 'ক্লাস শুরু' }]);
assert.throws(() => parseEvents('কাল | কিছু'));
const iframe = '<iframe src="https://www.google.com/maps/embed?pb=!1m18&amp;x=1" width="600"></iframe>';
assert.equal(mapSrc(iframe), 'https://www.google.com/maps/embed?pb=!1m18&x=1');
assert.equal(mapSrc('https://evil.example/maps/embed?x'), '');
console.log('সব পরীক্ষা পাস করেছে।');

// চলমান শিরোনাম
import { tickerItems, tickerSeconds } from '../src/lib/site';
{
  const N = [{ title: 'নোটিশ ১' }, { title: 'নোটিশ ২' }];
  const t1 = tickerItems({}, N, '/notices');
  if (t1.length !== 2 || t1[0].href !== '/notices') throw new Error('ticker notices');
  if (tickerItems({ tickerOn: false }, N, '/n').length) throw new Error('ticker off');
  const t2 = tickerItems({ tickerSource: 'both', tickerLines: 'ভর্তি চলছে | /apply\nশুধু লেখা\nখারাপ | javascript:alert(1)' }, N, '/notices');
  if (t2.length !== 5 || t2[0].href !== '/apply' || t2[1].href !== '' || t2[2].href !== '') throw new Error('ticker custom ' + JSON.stringify(t2));
  if (tickerItems({ tickerSource: 'custom' }, N, '/n').length !== 0) throw new Error('ticker custom empty');
  if (tickerSeconds([{ text: 'ক' }]) !== 15) throw new Error('ticker min seconds');
  if (tickerSeconds([{ text: 'ক'.repeat(100) }], 'slow') <= tickerSeconds([{ text: 'ক'.repeat(100) }], 'fast')) throw new Error('ticker speed');
  console.log('চলমান শিরোনামের পরীক্ষাও পাস।');
}
