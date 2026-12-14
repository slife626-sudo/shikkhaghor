/**
 * বর্ষ সমাপনী — কে কোন শ্রেণি/শাখায় যাবে আর নতুন রোল কত, তার হিসাব।
 * ডেটাবেস ছাড়া — scripts/test-promotion.ts এ পরীক্ষা করা যায়।
 */

export type PAction = 'promote' | 'retain' | 'graduate' | 'left';
export const GRADUATE = 'graduate';

export const ACTION_LABEL: Record<PAction, string> = {
  promote: 'উন্নীত', retain: 'একই শ্রেণিতে', graduate: 'পাস করে বিদায়', left: 'প্রতিষ্ঠান ছেড়েছে',
};

/** ইতিহাসে লেখা ফল (student_years.outcome) */
export const ACTION_OUTCOME: Record<string, string> = {
  promoted: 'উন্নীত', retained: 'একই শ্রেণিতে ছিল', graduated: 'পাস করে বিদায়', left: 'প্রতিষ্ঠান ছেড়েছে',
};

export type PClass = { id: string; name: string; sortOrder: number; sections: { id: string; name: string }[] };
export type PStudent = { id: string; classId: string; sectionId: string; roll: number; merit: number | null };
export type Move = { id: string; classId: string; sectionId: string; roll: number; outcome: 'promoted' | 'retained' };
export type Plan = { moves: Move[]; graduated: string[]; left: string[]; errors: string[] };

/**
 * কোন শ্রেণির পর কোনটা — আগে যা সেভ ছিল সেটা (শ্রেণি এখনো থাকলে), নইলে:
 * হিফজ বিভাগ একই শ্রেণিতে থাকে; শেষ শ্রেণি (পরে আর সক্রিয় শ্রেণি নেই) বিদায়; বাকিরা পরের সক্রিয় শ্রেণিতে।
 */
export function defaultTarget(classes: PClass[], c: PClass, inactive: Set<string>, saved: Record<string, string> = {}) {
  const s = saved[c.id];
  if (s === GRADUATE || (s && classes.some((x) => x.id === s))) return s;
  if (/হিফ[জয]|hifz/i.test(c.name)) return c.id;
  const later = classes
    .filter((x) => x.sortOrder > c.sortOrder && !inactive.has(x.id) && !/হিফ[জয]|hifz/i.test(x.name))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return later[0]?.id ?? GRADUATE;
}

/** নতুন শ্রেণিতে শাখা: একই নামের শাখা থাকলে সেটা, নইলে প্রথম শাখা */
export function targetSection(from: PClass | undefined, fromSectionId: string, to: PClass) {
  const name = from?.sections.find((s) => s.id === fromSectionId)?.name;
  const sorted = [...to.sections].sort((a, b) => a.name.localeCompare(b.name));
  return (name ? sorted.find((s) => s.name === name) : undefined) ?? sorted[0];
}

/**
 * পুরো পরিকল্পনা। প্রতিটি নতুন শাখায় রোল ১ থেকে:
 * আগে উন্নীতরা (মেধাক্রম বা আগের ক্রমে), তারপর যারা একই শ্রেণিতে থেকে গেল (আগের রোলের ক্রমে)।
 */
export function plan(
  classes: PClass[], students: PStudent[], actions: Map<string, PAction>, targets: Map<string, string>, rollMode: 'merit' | 'old',
): Plan {
  const byId = new Map(classes.map((c) => [c.id, c]));
  const errors: string[] = [];
  const graduated: string[] = [], left: string[] = [];
  type Slot = { s: PStudent; kind: 'promoted' | 'retained' };
  const buckets = new Map<string, { classId: string; list: Slot[] }>();
  const put = (classId: string, sectionId: string, slot: Slot) => {
    const b = buckets.get(sectionId) ?? { classId, list: [] };
    b.list.push(slot); buckets.set(sectionId, b);
  };

  for (const s of students) {
    const from = byId.get(s.classId);
    const a = actions.get(s.id) ?? 'promote';
    if (a === 'left') { left.push(s.id); continue; }
    if (a === 'graduate') { graduated.push(s.id); continue; }
    if (a === 'retain') {
      if (!from) { errors.push('শ্রেণি পাওয়া যায়নি'); continue; }
      put(from.id, s.sectionId, { s, kind: 'retained' });
      continue;
    }
    const t = targets.get(s.classId) ?? GRADUATE;
    if (t === GRADUATE) { graduated.push(s.id); continue; }
    const to = byId.get(t);
    if (!to) { errors.push(`${from?.name ?? 'একটি শ্রেণি'}: পরের শ্রেণি পাওয়া যায়নি`); continue; }
    const sec = to.id === s.classId ? to.sections.find((x) => x.id === s.sectionId) ?? targetSection(from, s.sectionId, to) : targetSection(from, s.sectionId, to);
    if (!sec) { errors.push(`${to.name}-এ কোনো শাখা নেই — আগে একাডেমিক সেটআপ থেকে শাখা যোগ করুন`); continue; }
    put(to.id, sec.id, { s, kind: 'promoted' });
  }

  const order = (s: PStudent) => byId.get(s.classId)?.sortOrder ?? 0;
  const secName = (s: PStudent) => byId.get(s.classId)?.sections.find((x) => x.id === s.sectionId)?.name ?? '';
  const oldCmp = (a: PStudent, b: PStudent) => order(a) - order(b) || secName(a).localeCompare(secName(b)) || a.roll - b.roll;
  const moves: Move[] = [];
  for (const [sectionId, b] of buckets) {
    const up = b.list.filter((x) => x.kind === 'promoted').map((x) => x.s)
      .sort((a, c) => (rollMode === 'merit' ? (a.merit ?? 1e9) - (c.merit ?? 1e9) : 0) || oldCmp(a, c));
    const stay = b.list.filter((x) => x.kind === 'retained').map((x) => x.s).sort(oldCmp);
    [...up, ...stay].forEach((s, i) => moves.push({
      id: s.id, classId: b.classId, sectionId, roll: i + 1, outcome: i < up.length ? 'promoted' : 'retained',
    }));
  }
  return { moves, graduated, left, errors: [...new Set(errors)] };
}

/** পরের বছরের নাম: "২০২৬" → "২০২৭", "2026-27" → "2027-28"; না বুঝলে ফাঁকা */
export function nextYearName(name: string) {
  const bnD = '০১২৩৪৫৬৭৮৯';
  const toEn = (x: string) => x.replace(/[০-৯]/g, (d) => String(bnD.indexOf(d)));
  const isBn = /[০-৯]/.test(name);
  const en = toEn(name.trim());
  const m = en.match(/^(\d{4})(?:\s*[-–/]\s*(\d{2,4}))?$/);
  if (!m) return '';
  const a = +m[1] + 1;
  let out = String(a);
  if (m[2]) out += '-' + (m[2].length === 2 ? String((a + 1) % 100).padStart(2, '0') : String(a + 1));
  return isBn ? out.replace(/\d/g, (d) => bnD[+d]) : out;
}
