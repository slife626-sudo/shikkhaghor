/**
 * ফলাফল কেন্দ্রের হিসাবের ইঞ্জিন — শুধু হিসাব, ডেটাবেস নেই।
 * তাই আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-result-engine.ts
 *
 * নিয়ম (বাংলাদেশ বোর্ডের মতো, সব কনফিগারযোগ্য):
 *  - বিষয়ের মোট = অংশগুলোর যোগফল (CQ + MCQ + ব্যবহারিক); অংশ না থাকলে একটাই নম্বর
 *  - পাস: মোট ≥ পাস নম্বর, আর componentPass চালু থাকলে প্রতিটি অংশে আলাদা পাস
 *  - গ্রেস: ফেল করা আবশ্যিক বিষয়ে সর্বোচ্চ graceMax নম্বর, সর্বোচ্চ graceSubjects টা বিষয়ে
 *    (অংশে ফেল বা অনুপস্থিত হলে গ্রেস নেই; কম লাগে এমন বিষয় আগে)
 *  - কোনো আবশ্যিক বিষয়ে F → GPA ০.০০, অকৃতকার্য
 *  - ৪র্থ বিষয়: পয়েন্ট থেকে optionalBonus (সাধারণত ২) বাদ দিয়ে বাকিটা যোগ; ফেল করলেও সমস্যা নেই
 *  - GPA = (আবশ্যিক বিষয়ের পয়েন্ট + বোনাস) ÷ আবশ্যিক বিষয়ের সংখ্যা, সর্বোচ্চ স্কেলের শীর্ষ পয়েন্ট
 *  - GPA-বহির্ভূত বিষয়ের গ্রেড দেখায়, কিন্তু GPA বা পাস-ফেলে প্রভাব নেই
 */
import type { GradeRule, RecordStatus, SubjectComponent, SubjectDetail, SubjectKind } from '@/db/schema-results';

/* ---------------- গ্রেড স্কেল ---------------- */
export const SCALE_PRESETS: Record<string, { label: string; scale: GradeRule[] }> = {
  bd5: {
    label: 'বাংলাদেশ স্কুল/কলেজ/আলিয়া (GPA ৫.০০)',
    scale: [
      { min: 80, letter: 'A+', point: 5 }, { min: 70, letter: 'A', point: 4 }, { min: 60, letter: 'A-', point: 3.5 },
      { min: 50, letter: 'B', point: 3 }, { min: 40, letter: 'C', point: 2 }, { min: 33, letter: 'D', point: 1 },
      { min: 0, letter: 'F', point: 0 },
    ],
  },
  ugc4: {
    label: 'বিশ্ববিদ্যালয় — UGC অভিন্ন গ্রেডিং (CGPA ৪.০০)',
    scale: [
      { min: 80, letter: 'A+', point: 4 }, { min: 75, letter: 'A', point: 3.75 }, { min: 70, letter: 'A-', point: 3.5 },
      { min: 65, letter: 'B+', point: 3.25 }, { min: 60, letter: 'B', point: 3 }, { min: 55, letter: 'B-', point: 2.75 },
      { min: 50, letter: 'C+', point: 2.5 }, { min: 45, letter: 'C', point: 2.25 }, { min: 40, letter: 'D', point: 2 },
      { min: 0, letter: 'F', point: 0 },
    ],
  },
  qawmi: {
    label: 'কওমি — বিভাগভিত্তিক (প্রয়োজনে সীমা বদলে নিন)',
    scale: [
      { min: 80, letter: 'মুমতায', point: 4 }, { min: 65, letter: 'জায়্যিদ জিদ্দান', point: 3 },
      { min: 50, letter: 'জায়্যিদ', point: 2 }, { min: 33, letter: 'মাকবুল', point: 1 }, { min: 0, letter: 'রাসিব', point: 0 },
    ],
  },
};

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
/** বাংলা অঙ্ক → ইংরেজি অঙ্ক */
export const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

export const round2 = (x: number) => Math.round((x + 1e-9) * 100) / 100;

export function sortScale(scale: GradeRule[]) {
  return [...scale].sort((a, b) => b.min - a.min);
}

/** "80 A+ 5" ধরনের লাইন থেকে স্কেল; ভুল থাকলে বার্তাসহ Error */
export function parseScale(text: string): GradeRule[] {
  const rules: GradeRule[] = [];
  for (const raw of asciiDigits(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/[,\t]+|\s+/).filter(Boolean);
    if (parts.length < 3) throw new Error(`"${line}" — প্রতি লাইনে: সর্বনিম্ন% গ্রেড পয়েন্ট (যেমন 80 A+ 5)`);
    const min = Number(parts[0]);
    const point = Number(parts[parts.length - 1]);
    const letter = parts.slice(1, -1).join(' ');
    if (!Number.isFinite(min) || min < 0 || min > 100) throw new Error(`"${line}" — সর্বনিম্ন শতাংশ ০–১০০ হতে হবে`);
    if (!Number.isFinite(point) || point < 0 || point > 10) throw new Error(`"${line}" — পয়েন্ট ০–১০ হতে হবে`);
    rules.push({ min, letter, point });
  }
  if (rules.length < 2) throw new Error('স্কেলে অন্তত দুটো লাইন লাগবে');
  if (new Set(rules.map((r) => r.min)).size !== rules.length) throw new Error('একই শতাংশ দুবার দেওয়া হয়েছে');
  const s = sortScale(rules);
  if (s[s.length - 1].min !== 0) throw new Error('শেষ লাইন ০% থেকে শুরু হতে হবে (অকৃতকার্য গ্রেড)');
  if (s[s.length - 1].point !== 0) throw new Error('০%-এর লাইনের পয়েন্ট ০ হতে হবে');
  for (let i = 1; i < s.length; i++) {
    if (s[i].point > s[i - 1].point) throw new Error('বেশি শতাংশের গ্রেডে পয়েন্ট কম হতে পারে না');
  }
  return s;
}

export const scaleToText = (scale: GradeRule[]) => sortScale(scale).map((r) => `${r.min} ${r.letter} ${r.point}`).join('\n');

export const maxPoint = (scale: GradeRule[]) => Math.max(...scale.map((r) => r.point));
const failRule = (scale: GradeRule[]) => sortScale(scale).at(-1)!;
const lowestPass = (scale: GradeRule[]) => sortScale(scale).filter((r) => r.point > 0).at(-1) ?? failRule(scale);

/** শতাংশ → গ্রেড */
export function ruleForPct(scale: GradeRule[], pct: number) {
  return sortScale(scale).find((r) => pct + 1e-9 >= r.min) ?? failRule(scale);
}

/** GPA → গ্রেড (যেমন ৪.৫০ → A) */
export function letterForGpa(scale: GradeRule[], gpa: number) {
  const byPoint = [...scale].sort((a, b) => b.point - a.point || b.min - a.min);
  return (byPoint.find((r) => r.point > 0 && gpa + 1e-9 >= r.point) ?? failRule(scale)).letter;
}

/* ---------------- ইনপুট ও আউটপুটের ধরন ---------------- */
export type EngineSettings = {
  scale: GradeRule[];
  passPct: number;
  componentPass: boolean;
  optionalBonus: number;
  graceMax: number;
  graceSubjects: number;
};

export type EngineSubject = {
  subjectId: string;
  name: string;
  kind: SubjectKind;
  /** অংশ না থাকলে পূর্ণমান */
  full: number;
  /** null → পূর্ণমানের passPct% */
  pass: number | null;
  components: SubjectComponent[];
};

export type EngineEntry = { subjectId: string; component: string; marks: number | null; absent: boolean };

export type EngineStudent = {
  id: string;
  roll: number;
  sectionId: string;
  /** শিক্ষার্থীর বেছে নেওয়া ৪র্থ বিষয় */
  fourthChoice: string | null;
  entries: EngineEntry[];
};

export type EngineResult = {
  studentId: string;
  roll: number;
  sectionId: string;
  total: number;
  fullTotal: number;
  gpa: number | null;
  gpaPlain: number | null;
  letter: string | null;
  status: RecordStatus;
  failedCount: number;
  graceUsed: number;
  detail: SubjectDetail[];
  meritClass: number | null;
  meritSection: number | null;
};

export const TOTAL_KEY = 'total';

/** বিষয়ের অংশ; অংশ না থাকলে একটাই "মোট" অংশ */
export function componentsOf(s: EngineSubject): SubjectComponent[] {
  return s.components.length ? s.components : [{ key: TOTAL_KEY, label: 'প্রাপ্ত নম্বর', full: s.full, pass: 0 }];
}

export const fullOf = (s: EngineSubject) => (s.components.length ? s.components.reduce((a, c) => a + c.full, 0) : s.full);
export const passOf = (s: EngineSubject, passPct: number) => s.pass ?? Math.ceil((fullOf(s) * passPct) / 100);

/**
 * শিক্ষার্থীর ৪র্থ বিষয়: বেছে নেওয়া থাকলে সেটা (যদি তা "ঐচ্ছিক" ধরনের হয়),
 * না থাকলে শ্রেণিতে ঐচ্ছিক বিষয় একটাই হলে সেটা, নইলে নেই।
 */
export function resolveFourth(subjects: EngineSubject[], choice: string | null) {
  const opts = subjects.filter((s) => s.kind === 'optional');
  if (choice && opts.some((s) => s.subjectId === choice)) return choice;
  return opts.length === 1 ? opts[0].subjectId : null;
}

/* ---------------- একজন শিক্ষার্থীর ফল ---------------- */
export function computeStudent(subjects: EngineSubject[], st: EngineSettings, student: EngineStudent): EngineResult {
  const scale = sortScale(st.scale);
  const fourth = resolveFourth(subjects, student.fourthChoice);
  const entry = new Map(student.entries.map((e) => [`${e.subjectId}|${e.component}`, e]));

  // ঐচ্ছিক ধরনের যে বিষয় এই শিক্ষার্থীর ৪র্থ বিষয় নয়, সেটা সে নেয়নি
  const taken = subjects.filter((s) => s.kind !== 'optional' || s.subjectId === fourth);

  const detail: (SubjectDetail & { _compFail: boolean })[] = taken.map((s) => {
    const comps = componentsOf(s).map((c) => {
      const e = entry.get(`${s.subjectId}|${c.key}`);
      const absent = Boolean(e?.absent);
      return { ...c, absent, marks: absent ? 0 : (e?.marks ?? null) };
    });
    const missing = comps.some((c) => c.marks == null);
    const absent = comps.every((c) => c.absent);
    const total = missing ? null : round2(comps.reduce((a, c) => a + (c.marks ?? 0), 0));
    const full = fullOf(s);
    const pass = passOf(s, st.passPct);
    const compFail = st.componentPass && s.components.length > 0 && comps.some((c) => c.pass > 0 && (c.marks ?? 0) + 1e-9 < c.pass);
    const passed = total == null ? null : total + 1e-9 >= pass && !compFail && !absent;
    return {
      subjectId: s.subjectId, name: s.name, kind: s.kind, full, pass, total, components: comps,
      grace: 0, absent, passed, letter: null, point: null, isFourth: s.subjectId === fourth, _compFail: compFail,
    };
  });

  // গ্রেস নম্বর
  let graceUsed = 0;
  if (st.graceMax > 0 && st.graceSubjects > 0) {
    const cands = detail
      .filter((d) => d.kind === 'compulsory' && !d.isFourth && d.passed === false && d.total != null && !d._compFail && !d.absent)
      .map((d) => ({ d, need: round2(d.pass - d.total!) }))
      .filter((x) => x.need > 0 && x.need <= st.graceMax + 1e-9)
      .sort((a, b) => a.need - b.need)
      .slice(0, st.graceSubjects);
    for (const { d, need } of cands) {
      d.total = round2(d.total! + need);
      d.grace = need;
      d.passed = true;
      graceUsed += need;
    }
  }

  // গ্রেড ও পয়েন্ট
  for (const d of detail) {
    if (d.passed == null) continue;
    let r = d.passed ? ruleForPct(scale, (d.total! / d.full) * 100) : failRule(scale);
    // পাস নম্বর স্কেলের সর্বনিম্ন পাস-গ্রেডের চেয়ে কম রাখা হলে, পাস করলেও F না দেখিয়ে সর্বনিম্ন পাস-গ্রেড
    if (d.passed && r.point === 0) r = lowestPass(scale);
    d.letter = r.letter;
    d.point = r.point;
  }

  const compulsory = detail.filter((d) => d.kind === 'compulsory' && !d.isFourth);
  const fourthD = detail.find((d) => d.isFourth);
  const counted = [...compulsory, ...(fourthD ? [fourthD] : [])];
  const missing = counted.some((d) => d.total == null) || compulsory.length === 0;
  const failedCount = compulsory.filter((d) => d.passed === false).length;
  const total = round2(detail.reduce((a, d) => a + (d.total ?? 0), 0));
  const fullTotal = detail.reduce((a, d) => a + d.full, 0);

  let gpa: number | null = null, gpaPlain: number | null = null, letter: string | null = null;
  let status: RecordStatus = 'incomplete';
  if (!missing) {
    if (failedCount > 0) {
      status = 'failed'; gpa = 0; gpaPlain = 0; letter = failRule(scale).letter;
    } else {
      const sum = compulsory.reduce((a, d) => a + (d.point ?? 0), 0);
      const bonus = fourthD?.passed ? Math.max(0, (fourthD.point ?? 0) - st.optionalBonus) : 0;
      gpaPlain = round2(sum / compulsory.length);
      gpa = Math.min(maxPoint(scale), round2((sum + bonus) / compulsory.length));
      letter = letterForGpa(scale, gpa);
      status = 'passed';
    }
  }

  return {
    studentId: student.id, roll: student.roll, sectionId: student.sectionId,
    total, fullTotal, gpa, gpaPlain, letter, status, failedCount, graceUsed: round2(graceUsed),
    detail: detail.map(({ _compFail, ...d }) => d), meritClass: null, meritSection: null,
  };
}

/* ---------------- মেধাক্রম ---------------- */
/**
 * ক্রম: উত্তীর্ণরা আগে → GPA বেশি → মোট নম্বর বেশি → রোল কম।
 * GPA ও মোট নম্বর হুবহু এক হলে একই মেধাক্রম (১, ১, ৩ …)। অসম্পূর্ণদের মেধাক্রম নেই।
 */
export function rank(results: EngineResult[]) {
  const order = (a: EngineResult, b: EngineResult) =>
    Number(a.status === 'failed') - Number(b.status === 'failed') ||
    (b.gpa ?? 0) - (a.gpa ?? 0) || b.total - a.total || a.roll - b.roll;
  const same = (a: EngineResult, b: EngineResult) => a.status === b.status && a.gpa === b.gpa && a.total === b.total;
  const assign = (list: EngineResult[], key: 'meritClass' | 'meritSection') => {
    const sorted = list.filter((r) => r.status !== 'incomplete').sort(order);
    sorted.forEach((r, i) => { r[key] = i > 0 && same(r, sorted[i - 1]) ? sorted[i - 1][key] : i + 1; });
  };
  assign(results, 'meritClass');
  const bySec = new Map<string, EngineResult[]>();
  results.forEach((r) => bySec.set(r.sectionId, [...(bySec.get(r.sectionId) ?? []), r]));
  bySec.forEach((list) => assign(list, 'meritSection'));
  return results;
}

export function computeClass(subjects: EngineSubject[], st: EngineSettings, students: EngineStudent[]) {
  return rank(students.map((s) => computeStudent(subjects, st, s)));
}

/* ---------------- সম্মিলিত (বার্ষিক) ফল ---------------- */
export type ComboPartInput = { weight: number; detail: Map<string, SubjectDetail[]> };

/**
 * কয়েকটা পরীক্ষার ফল ভার অনুযায়ী মেলানো। প্রতিটি বিষয়ে প্রতিটি পরীক্ষার শতাংশ নিয়ে ভারযুক্ত গড়,
 * তারপর শেষ পরীক্ষার পূর্ণমান ও নিয়মে গ্রেড ও GPA। কোনো পরীক্ষায় বিষয়টার নম্বর না থাকলে অসম্পূর্ণ।
 * (গ্রেস প্রতিটি পরীক্ষাতেই আগে ধরা হয়েছে, এখানে আবার নয়; অংশে আলাদা পাসও এখানে দেখা হয় না।)
 */
export function combineClass(
  parts: ComboPartInput[], st: EngineSettings,
  students: { id: string; roll: number; sectionId: string }[],
) {
  const last = parts[parts.length - 1];
  const wSum = parts.reduce((a, p) => a + p.weight, 0) || 1;
  const settings: EngineSettings = { ...st, componentPass: false, graceMax: 0, graceSubjects: 0 };
  return rank(students.map((stu) => {
    const base = last.detail.get(stu.id) ?? [];
    const subjects: EngineSubject[] = base.map((d) => ({
      subjectId: d.subjectId, name: d.name, kind: d.kind, full: d.full, pass: d.pass, components: [],
    }));
    const entries: EngineEntry[] = base.map((d) => {
      let acc = 0, ok = true;
      for (const p of parts) {
        const x = p.detail.get(stu.id)?.find((y) => y.subjectId === d.subjectId);
        if (!x || x.total == null || !x.full) { ok = false; break; }
        acc += p.weight * (x.total / x.full);
      }
      return { subjectId: d.subjectId, component: TOTAL_KEY, marks: ok ? round2((acc / wSum) * d.full) : null, absent: false };
    });
    const fourth = base.find((d) => d.isFourth)?.subjectId ?? null;
    return computeStudent(subjects, settings, { id: stu.id, roll: stu.roll, sectionId: stu.sectionId, fourthChoice: fourth, entries });
  }));
}

export type Promotion = 'promoted' | 'conditional' | 'detained' | 'incomplete';
export function promotionOf(r: EngineResult, maxFail: number): Promotion {
  if (r.status === 'incomplete') return 'incomplete';
  if (r.status === 'passed') return 'promoted';
  return r.failedCount <= maxFail ? 'conditional' : 'detained';
}
export const PROMOTION_LABEL: Record<Promotion, string> = {
  promoted: 'উত্তীর্ণ', conditional: 'শর্তসাপেক্ষে উত্তীর্ণ', detained: 'অনুত্তীর্ণ', incomplete: 'অসম্পূর্ণ',
};

/* ---------------- Excel থেকে পেস্ট করা নম্বর ---------------- */
export type PastedRow = { roll: number; values: (number | 'AB' | null)[] };

/**
 * প্রতি লাইনে: রোল, তারপর প্রতিটি অংশের নম্বর (Tab, কমা বা স্পেস দিয়ে আলাদা)।
 * AB / অনুপস্থিত = অনুপস্থিত; ফাঁকা বা - = বাকি। প্রথম লাইনে শিরোনাম থাকলে বাদ।
 */
export function parsePasted(text: string, componentCount: number): { rows: PastedRow[]; errors: string[] } {
  const rows: PastedRow[] = [];
  const errors: string[] = [];
  const lines = asciiDigits(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    const cells = line.includes('\t') ? line.split('\t') : line.includes(',') ? line.split(',') : line.split(/\s+/);
    const roll = Number(cells[0]?.trim());
    if (!Number.isInteger(roll) || roll <= 0) {
      if (i === 0) return; // শিরোনামের লাইন
      errors.push(`লাইন ${i + 1}: রোল সঠিক নয়`);
      return;
    }
    const values: PastedRow['values'] = [];
    for (let k = 0; k < componentCount; k++) {
      const c = (cells[k + 1] ?? '').trim();
      if (c === '' || c === '-') values.push(null);
      else if (/^(ab|a|অনুপস্থিত|অ)$/i.test(c)) values.push('AB');
      else {
        const v = Number(c);
        if (!Number.isFinite(v) || v < 0) { errors.push(`লাইন ${i + 1}: "${c}" নম্বর নয়`); values.push(null); }
        else values.push(v);
      }
    }
    rows.push({ roll, values });
  });
  return { rows, errors };
}
