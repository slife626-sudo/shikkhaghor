/**
 * প্রশ্নব্যাংক ও প্রশ্নপত্র। Neon-এ টেবিল তৈরি: neon-update-10.sql (অথবা npm run db:push)।
 * প্রশ্নপত্রে প্রশ্নের "ছাপ" (body) জমা থাকে — পরে ব্যাংকের প্রশ্ন বদলালেও চূড়ান্ত প্রশ্নপত্র বদলায় না।
 */
import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { classes, exams, institutions, subjects, users } from './schema';
import type { QBody, QKind, QSection } from '../lib/qpaper';

export type PaperStatus = 'draft' | 'submitted' | 'final';

export const qbQuestions = pgTable('qb_questions', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  chapter: text('chapter'),
  kind: text('kind').$type<QKind>().notNull(),
  body: jsonb('body').$type<QBody>().notNull(),
  marks: doublePrecision('marks').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('qb_questions_subject').on(t.institutionId, t.subjectId, t.kind)]);

export const qpPapers = pgTable('qp_papers', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').references(() => exams.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  fullMarks: doublePrecision('full_marks').notNull(),
  duration: text('duration'),
  instructions: text('instructions'),
  sections: jsonb('sections').$type<QSection[]>().notNull(),
  /** MCQ সেটের সংখ্যা ১–৪ */
  sets: integer('sets').notNull().default(1),
  shuffleOptions: boolean('shuffle_options').notNull().default(true),
  seed: integer('seed').notNull(),
  status: text('status').$type<PaperStatus>().notNull().default('draft'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  finalizedBy: uuid('finalized_by').references(() => users.id, { onDelete: 'set null' }),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('qp_papers_inst').on(t.institutionId, t.subjectId)]);

export const qpItems = pgTable('qp_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  paperId: uuid('paper_id').notNull().references(() => qpPapers.id, { onDelete: 'cascade' }),
  sectionId: text('section_id').notNull(),
  questionId: uuid('question_id').references(() => qbQuestions.id, { onDelete: 'set null' }),
  kind: text('kind').$type<QKind>().notNull(),
  body: jsonb('body').$type<QBody>().notNull(),
  marks: doublePrecision('marks').notNull(),
  sort: integer('sort').notNull().default(0),
}, (t) => [index('qp_items_paper').on(t.paperId, t.sectionId, t.sort)]);
