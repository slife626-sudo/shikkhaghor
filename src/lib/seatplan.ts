/**
 * পরীক্ষার আসন বিন্যাস — এক বেঞ্চে যতটা সম্ভব ভিন্ন শ্রেণির শিক্ষার্থী।
 * ডেটাবেস ছাড়া — scripts/test-seatplan.ts
 */

export type SeatRoomIn = { name: string; benches: number; perBench: number };
export type SeatStudent = { id: string; classId: string };
export type Seat<S> = { room: number; bench: number; pos: number; s: S };

export const roomCapacity = (rooms: SeatRoomIn[]) => rooms.reduce((a, r) => a + Math.max(0, r.benches) * Math.max(0, r.perBench), 0);

/**
 * groups — শ্রেণি অনুযায়ী শিক্ষার্থী (রোল ক্রমে)।
 * প্রতিটি বেঞ্চে যে শ্রেণিগুলোর বেশি শিক্ষার্থী বাকি, সেগুলো থেকে একজন করে বসে —
 * ফলে পাশাপাশি একই শ্রেণি আসে কেবল যখন অন্য শ্রেণি আর বাকি নেই।
 * পাশের বেঞ্চে একই অবস্থানে একই শ্রেণি যেন না পড়ে, তাই অবস্থান ঘুরিয়ে বসানো হয়।
 */
export function seatPlan<S extends SeatStudent>(rooms: SeatRoomIn[], groups: S[][]) {
  const q = groups.map((g) => [...g]).filter((g) => g.length);
  const seats: Seat<S>[] = [];
  let benchNo = 0;
  for (let r = 0; r < rooms.length; r++) {
    const room = rooms[r];
    for (let b = 1; b <= room.benches; b++, benchNo++) {
      const live = q.map((g, i) => ({ i, n: g.length })).filter((x) => x.n > 0);
      if (!live.length) break;
      // বেশি বাকি আগে; সমান হলে মূল ক্রম
      live.sort((a, z) => z.n - a.n || a.i - z.i);
      const pick: number[] = [];
      for (let k = 0; k < room.perBench; k++) {
        const distinct = live.find((x) => !pick.includes(x.i) && q[x.i].length > pick.filter((p) => p === x.i).length);
        const any = distinct ?? live.find((x) => q[x.i].length > pick.filter((p) => p === x.i).length);
        if (!any) break;
        pick.push(any.i);
      }
      // ঘুরিয়ে বসানো
      const rot = pick.length ? benchNo % pick.length : 0;
      const order = [...pick.slice(rot), ...pick.slice(0, rot)];
      order.forEach((gi, pos) => {
        const s = q[gi].shift();
        if (s) seats.push({ room: r, bench: b, pos: pos + 1, s });
      });
    }
  }
  const left = q.flat();
  return { seats, left };
}

/** কক্ষের দরজায় টাঙানোর তালিকা: প্রতি শ্রেণির রোলগুলো ছোট পরিসরে ("১–১২, ১৫") */
export function rollRanges(rolls: number[]) {
  const xs = [...new Set(rolls)].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const x of xs) {
    const last = out[out.length - 1];
    if (last && x === last[1] + 1) last[1] = x;
    else out.push([x, x]);
  }
  return out;
}

/** "কক্ষ ১০১, 5, 2" প্রতি লাইনে → কক্ষের তালিকা */
export function parseRooms(text: string): SeatRoomIn[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const parts = l.split(/[,،]/).map((x) => x.trim());
    const num = (x: string | undefined, d: number) => {
      const n = parseInt(String(x ?? '').replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))), 10);
      return Number.isFinite(n) && n > 0 ? Math.min(n, 200) : d;
    };
    return { name: (parts[0] || 'কক্ষ').slice(0, 40), benches: num(parts[1], 10), perBench: num(parts[2], 2) };
  }).slice(0, 60);
}
