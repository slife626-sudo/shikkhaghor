/**
 * বর্ষ সমাপনী ও উন্নীতকরণ।
 * Neon-এ টেবিল তৈরি: neon-update-9.sql (অথবা npm run db:push)।
 *
 * student_years — বছর শেষে প্রত্যেক শিক্ষার্থী সেই বছর কোন শ্রেণি/শাখা/রোলে ছিল তার স্থায়ী ছাপ।
 * পুরোনো বছরের পরীক্ষার ফল, মার্কশিট ও টেবুলেশন এটা দেখেই সঠিক শ্রেণি-রোলে দেখায়।
 * year_closings — কে কবে কোন বছর বন্ধ করেছেন (শেষটা ফিরিয়ে নেওয়ার জন্যও লাগে)।
 */
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { academicYears, classes, institutions, sections, students, users } from './schema';

export type YearOutcome = 'promoted' | 'retained' | 'graduated' | 'left';

export const studentYears = pgTable('student_years', {
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  yearId: uuid('year_id').notNull().references(() => academicYears.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  sectionId: uuid('section_id').notNull().references(() => sections.id, { onDelete: 'cascade' }),
  roll: integer('roll').notNull(),
  outcome: text('outcome').$type<YearOutcome>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  primaryKey({ columns: [t.studentId, t.yearId] }),
  index('student_years_year_class').on(t.yearId, t.classId),
]);

export type ClosingSummary = {
  promoted: number; retained: number; graduated: number; left: number;
  sessionFee: boolean; feeRef: string | null; feeInvoices: number;
};

export const yearClosings = pgTable('year_closings', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  fromYearId: uuid('from_year_id').notNull().references(() => academicYears.id, { onDelete: 'cascade' }),
  /** ফিরিয়ে নিলে নতুন বছরটা মুছে যায় — তখন null */
  toYearId: uuid('to_year_id').references(() => academicYears.id, { onDelete: 'set null' }),
  toYearName: text('to_year_name').notNull(),
  summary: jsonb('summary').$type<ClosingSummary>().notNull(),
  byUser: uuid('by_user').references(() => users.id, { onDelete: 'set null' }),
  undoneAt: timestamp('undone_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('year_closings_inst').on(t.institutionId)]);
