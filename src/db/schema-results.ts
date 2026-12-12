/**
 * ফলাফল কেন্দ্র (উন্নত ফলাফল ব্যবস্থা) — নতুন টেবিল।
 * আগের exams / marks টেবিলে কোনো কলাম বদলানো হয়নি; সব নতুন তথ্য এখানে।
 * Neon-এ টেবিল তৈরি: neon-update-4.sql (অথবা npm run db:push)।
 */
import {
  boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { academicYears, classes, exams, institutions, sections, students, subjects, users } from './schema';

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

/* ---------- ধরন ---------- */
export type GradeRule = { min: number; letter: string; point: number };
export type SubjectComponent = { key: string; label: string; full: number; pass: number };
export type SubjectKind = 'compulsory' | 'optional' | 'non_gpa';
export type WorkflowStatus = 'entry' | 'review' | 'approved' | 'published';
export type RecordStatus = 'passed' | 'failed' | 'incomplete';
export type ReviewStatus = 'pending' | 'changed' | 'unchanged' | 'rejected';

/** রেকর্ডে রাখা প্রতিটি বিষয়ের বিস্তারিত (ছাপা ও বিশ্লেষণের জন্য) */
export type SubjectDetail = {
  subjectId: string;
  name: string;
  kind: SubjectKind;
  full: number;
  pass: number;
  /** null = নম্বর বাকি */
  total: number | null;
  components: { key: string; label: string; full: number; pass: number; marks: number | null; absent: boolean }[];
  grace: number;
  absent: boolean;
  passed: boolean | null;
  letter: string | null;
  point: number | null;
  /** এই শিক্ষার্থীর ৪র্থ বিষয় কিনা */
  isFourth: boolean;
};

/* ---------- প্রতিটি পরীক্ষার নিয়ম ও অবস্থা ---------- */
export const resultSettings = pgTable('result_settings', {
  examId: uuid('exam_id').primaryKey().references(() => exams.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  scale: jsonb('scale').$type<GradeRule[]>().notNull(),
  passPct: integer('pass_pct').notNull().default(33),
  /** CQ / MCQ / ব্যবহারিক আলাদাভাবে পাস করতে হবে কিনা */
  componentPass: boolean('component_pass').notNull().default(true),
  /** ৪র্থ বিষয়ের পয়েন্ট থেকে যতটুকু বাদ দিয়ে বোনাস যোগ হয় */
  optionalBonus: doublePrecision('optional_bonus').notNull().default(2),
  /** একটা বিষয়ে সর্বোচ্চ কত গ্রেস নম্বর */
  graceMax: integer('grace_max').notNull().default(0),
  /** সর্বোচ্চ কয়টা বিষয়ে গ্রেস */
  graceSubjects: integer('grace_subjects').notNull().default(0),
  status: text('status').$type<WorkflowStatus>().notNull().default('entry'),
  /** এই তারিখ পর্যন্ত অভিভাবক পুনঃনিরীক্ষণের আবেদন করতে পারবেন */
  reviewUntil: date('review_until'),
  computedAt: timestamp('computed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/** বিষয়ের ধরন, পূর্ণমান, পাস নম্বর ও অংশ (CQ/MCQ/ব্যবহারিক) — পরীক্ষাভিত্তিক */
export const resultSubjectRules = pgTable('result_subject_rules', {
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<SubjectKind>().notNull().default('compulsory'),
  fullMarks: integer('full_marks').notNull(),
  /** null হলে পূর্ণমানের pass_pct% */
  passMarks: integer('pass_marks'),
  components: jsonb('components').$type<SubjectComponent[]>().notNull().default([]),
}, (t) => [primaryKey({ columns: [t.examId, t.subjectId] })]);

/** শিক্ষার্থীর ৪র্থ (ঐচ্ছিক) বিষয় */
export const resultOptionalChoices = pgTable('result_optional_choices', {
  studentId: uuid('student_id').primaryKey().references(() => students.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
});

/** অংশভিত্তিক নম্বর; অংশ না থাকলে component = 'total' */
export const resultEntries = pgTable('result_entries', {
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  component: text('component').notNull(),
  marks: doublePrecision('marks'),
  absent: boolean('absent').notNull().default(false),
  enteredBy: uuid('entered_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  primaryKey({ columns: [t.examId, t.studentId, t.subjectId, t.component] }),
  index('result_entries_exam_subject').on(t.examId, t.subjectId),
]);

/** শিক্ষক এক শাখার এক বিষয়ের নম্বর "জমা" দিলে — এরপর শুধু অ্যাডমিন খুলে দিতে পারেন */
export const resultSubmissions = pgTable('result_submissions', {
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  sectionId: uuid('section_id').notNull().references(() => sections.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.examId, t.sectionId, t.subjectId] })]);

/** হিসাব করা ফল — প্রতিবার নম্বর সেভের পর ওই শ্রেণির জন্য নতুন করে লেখা হয় */
export const resultRecords = pgTable('result_records', {
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  sectionId: uuid('section_id').notNull().references(() => sections.id, { onDelete: 'cascade' }),
  total: doublePrecision('total').notNull().default(0),
  fullTotal: integer('full_total').notNull().default(0),
  gpa: doublePrecision('gpa'),
  /** ৪র্থ বিষয় ছাড়া GPA */
  gpaPlain: doublePrecision('gpa_plain'),
  letter: text('letter'),
  status: text('status').$type<RecordStatus>().notNull(),
  failedCount: integer('failed_count').notNull().default(0),
  graceUsed: doublePrecision('grace_used').notNull().default(0),
  meritClass: integer('merit_class'),
  meritSection: integer('merit_section'),
  detail: jsonb('detail').$type<SubjectDetail[]>().notNull(),
  /** মার্কশিট যাচাইয়ের কোড (QR) — আবার হিসাব হলেও বদলায় না */
  verifyCode: text('verify_code').notNull(),
  computedAt: timestamp('computed_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  primaryKey({ columns: [t.examId, t.studentId] }),
  uniqueIndex('result_records_verify').on(t.verifyCode),
  index('result_records_exam_class').on(t.examId, t.classId),
]);

/** কে কখন কী বদলেছেন */
export const resultAudit = pgTable('result_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').references(() => exams.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  note: text('note'),
  detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('result_audit_exam').on(t.examId, t.createdAt)]);

/** পুনঃনিরীক্ষণের আবেদন */
export const resultReviews = pgTable('result_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason').notNull().default(''),
  status: text('status').$type<ReviewStatus>().notNull().default('pending'),
  oldTotal: doublePrecision('old_total'),
  newTotal: doublePrecision('new_total'),
  response: text('response'),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('result_reviews_exam').on(t.examId), index('result_reviews_student').on(t.studentId)]);

/** সম্মিলিত (বার্ষিক) ফল — কয়েকটা পরীক্ষার ভারযুক্ত গড় */
export const resultCombos = pgTable('result_combos', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  yearId: uuid('year_id').notNull().references(() => academicYears.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  parts: jsonb('parts').$type<{ examId: string; weight: number }[]>().notNull(),
  /** কয়টা বিষয়ে ফেল করেও শর্তসাপেক্ষে পরের শ্রেণিতে ওঠা যাবে */
  promoteMaxFail: integer('promote_max_fail').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('result_combos_inst').on(t.institutionId)]);
