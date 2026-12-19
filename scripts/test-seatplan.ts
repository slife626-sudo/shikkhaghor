import assert from 'node:assert/strict';
import { parseRooms, rollRanges, roomCapacity, seatPlan } from '../src/lib/seatplan';

const mk = (c: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${c}${i + 1}`, classId: c }));

// তিন শ্রেণি, দুই কক্ষ
const rooms = [{ name: 'A', benches: 5, perBench: 2 }, { name: 'B', benches: 6, perBench: 3 }];
assert.equal(roomCapacity(rooms), 28);
const { seats, left } = seatPlan(rooms, [mk('x', 10), mk('y', 8), mk('z', 6)]);
assert.equal(seats.length, 24);
assert.equal(left.length, 0);
// প্রত্যেকে একবারই
assert.equal(new Set(seats.map((s) => s.s.id)).size, 24);
// পাশাপাশি একই শ্রেণি নেই যতক্ষণ অন্য শ্রেণি বাকি থাকে — এখানে কোথাও নয়
const benches = new Map<string, string[]>();
for (const s of seats) benches.set(`${s.room}-${s.bench}`, [...(benches.get(`${s.room}-${s.bench}`) ?? []), s.s.classId]);
for (const [k, cs] of benches) assert.equal(new Set(cs).size, cs.length, `bench ${k} has repeats: ${cs}`);
// রোল ক্রম শ্রেণির ভেতরে বজায় থাকে
const xs = seats.filter((s) => s.s.classId === 'x').map((s) => s.s.id);
assert.deepEqual(xs, mk('x', 10).map((s) => s.id));

// জায়গা কম হলে বাকি থাকে
const small = seatPlan([{ name: 'A', benches: 2, perBench: 2 }], [mk('x', 5)]);
assert.equal(small.seats.length, 4);
assert.equal(small.left.length, 1);

// একটাই শ্রেণি হলে পাশাপাশি বসতে বাধ্য
assert.equal(seatPlan([{ name: 'A', benches: 3, perBench: 2 }], [mk('x', 6)]).seats.length, 6);

assert.deepEqual(rollRanges([5, 1, 2, 3, 9, 10, 3]), [[1, 3], [5, 5], [9, 10]]);
assert.deepEqual(parseRooms('কক্ষ ১০১, ১২, ৩\n\nহল,20\nX'), [
  { name: 'কক্ষ ১০১', benches: 12, perBench: 3 }, { name: 'হল', benches: 20, perBench: 2 }, { name: 'X', benches: 10, perBench: 2 },
]);
console.log('seatplan ok');
