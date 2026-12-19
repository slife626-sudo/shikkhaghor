/**
 * ক্লাস রুটিন — ঘরের চাবি আর শিক্ষকের সময় মিলে যাওয়া (একই সময়ে দুই শাখা) খোঁজা।
 * ডেটাবেস ছাড়া — scripts/test-routine.ts
 */

export type Slot = { sectionId: string; day: number; period: number; subjectId: string | null; teacherId: string | null };

export const slotKey = (day: number, period: number) => `${day}_${period}`;

/**
 * একই শিক্ষক একই বার ও পিরিয়ডে একাধিক শাখায় — সেগুলোর তালিকা।
 * mine = এই শাখার নতুন ঘরগুলো, others = অন্য শাখার জমা থাকা ঘর।
 */
export function teacherClashes(mine: Slot[], others: Slot[]) {
  const out: { day: number; period: number; teacherId: string; sectionIds: string[] }[] = [];
  const by = new Map<string, Set<string>>();
  for (const s of [...mine, ...others]) {
    if (!s.teacherId) continue;
    const k = `${s.teacherId}|${s.day}|${s.period}`;
    const set = by.get(k) ?? new Set<string>();
    set.add(s.sectionId);
    by.set(k, set);
  }
  const myKeys = new Set(mine.filter((s) => s.teacherId).map((s) => `${s.teacherId}|${s.day}|${s.period}`));
  for (const [k, set] of by) {
    if (set.size < 2 || !myKeys.has(k)) continue;
    const [teacherId, day, period] = k.split('|');
    out.push({ day: +day, period: +period, teacherId, sectionIds: [...set] });
  }
  return out.sort((a, b) => a.day - b.day || a.period - b.period);
}

/** "09:00" → "৯:০০"; ফাঁকা হলে ফাঁকা */
export function bnTime(t: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return t;
  const h = +m[1] % 12 || 12;
  const bn = (x: string) => x.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
  return bn(`${h}:${m[2]}`);
}
