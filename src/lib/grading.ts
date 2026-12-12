/** বাংলাদেশের GPA ৫ পদ্ধতি */
export const GRADE_SCALE = [
  { min: 80, letter: 'A+', point: 5 },
  { min: 70, letter: 'A', point: 4 },
  { min: 60, letter: 'A-', point: 3.5 },
  { min: 50, letter: 'B', point: 3 },
  { min: 40, letter: 'C', point: 2 },
  { min: 33, letter: 'D', point: 1 },
  { min: 0, letter: 'F', point: 0 },
] as const;

export function grade(marks: number, fullMarks = 100) {
  const pct = (marks / fullMarks) * 100;
  return GRADE_SCALE.find((g) => pct >= g.min)!;
}

export const gpaLetter = (g: number) =>
  g >= 5 ? 'A+' : g >= 4 ? 'A' : g >= 3.5 ? 'A-' : g >= 3 ? 'B' : g >= 2 ? 'C' : g >= 1 ? 'D' : 'F';

type SubjectMark = { subjectId: string; fullMarks: number; marks: number | null };

/** একজন শিক্ষার্থীর ফল: কোনো বিষয়ে F থাকলে GPA ০; কোনো নম্বর বাকি থাকলে gpa = null */
export function computeResult(rows: SubjectMark[]) {
  let total = 0, points = 0, fail = false, missing = 0;
  const detail = rows.map((r) => {
    if (r.marks == null) { missing++; return { ...r, letter: null, point: null }; }
    const g = grade(r.marks, r.fullMarks);
    total += r.marks; points += g.point; if (g.point === 0) fail = true;
    return { ...r, letter: g.letter, point: g.point };
  });
  const gpa = missing || !rows.length ? null : fail ? 0 : Math.round((points / rows.length) * 100) / 100;
  return { detail, total, gpa, fail, missing, letter: gpa == null ? null : fail ? 'F' : gpaLetter(gpa) };
}
