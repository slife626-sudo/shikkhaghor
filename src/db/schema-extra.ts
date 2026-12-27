/**
 * সনদপত্র, ক্লাস রুটিন, পরীক্ষার রুটিন ও আসন বিন্যাস, অনলাইন পেমেন্ট গেটওয়ে।
 * Neon-এ টেবিল তৈরি: neon-update-11.sql (অথবা npm run db:push)।
 */
import { boolean, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { classes, exams, guardians, institutions, memberships, payments, sections, students, subjects, users } from './schema';

export const certificates = pgTable('certificates', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').references(() => students.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(),
  serial: text('serial').notNull(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  data: jsonb('data').$type<Record<string, string>>().notNull().default({}),
  issuedOn: date('issued_on').notNull(),
  issuedBy: uuid('issued_by').references(() => users.id, { onDelete: 'set null' }),
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  voidReason: text('void_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('certificates_serial').on(t.institutionId, t.serial)]);

export const classRoutine = pgTable('class_routine', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  sectionId: uuid('section_id').notNull().references(() => sections.id, { onDelete: 'cascade' }),
  day: integer('day').notNull(),
  period: integer('period').notNull(),
  subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
  teacherId: uuid('teacher_id').references(() => memberships.id, { onDelete: 'set null' }),
  note: text('note'),
}, (t) => [uniqueIndex('class_routine_slot').on(t.sectionId, t.day, t.period), index('class_routine_teacher').on(t.teacherId)]);

export const examSchedule = pgTable('exam_schedule', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  examDate: date('exam_date').notNull(),
  startTime: text('start_time'),
  endTime: text('end_time'),
}, (t) => [uniqueIndex('exam_schedule_slot').on(t.examId, t.classId, t.subjectId)]);

export type SeatRoom = { name: string; benches: number; perBench: number };

export const examSeatplans = pgTable('exam_seatplans', {
  examId: uuid('exam_id').primaryKey().references(() => exams.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  rooms: jsonb('rooms').$type<SeatRoom[]>().notNull().default([]),
  classIds: jsonb('class_ids').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type GatewayStatus = 'pending' | 'paid' | 'failed' | 'cancelled';

export const gatewayPayments = pgTable('gateway_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  tranId: text('tran_id').notNull().unique(),
  amount: integer('amount').notNull(),
  invoiceIds: jsonb('invoice_ids').$type<string[]>().notNull().default([]),
  status: text('status').$type<GatewayStatus>().notNull().default('pending'),
  valId: text('val_id'),
  paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  note: text('note'),
  raw: jsonb('raw').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('gateway_payments_student').on(t.institutionId, t.studentId)]);

/* ---------- অভিভাবকের মতামত ও অভিযোগ (neon-update-12.sql) ---------- */
export type FeedbackStatus = 'new' | 'seen' | 'resolved';
export const feedback = pgTable('feedback', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  guardianId: uuid('guardian_id').references(() => guardians.id, { onDelete: 'set null' }),
  studentId: uuid('student_id').references(() => students.id, { onDelete: 'set null' }),
  source: text('source').$type<'portal' | 'web'>().notNull().default('portal'),
  category: text('category').notNull().default('other'),
  message: text('message').notNull(),
  anonymous: boolean('anonymous').notNull().default(false),
  name: text('name'),
  phone: text('phone'),
  status: text('status').$type<FeedbackStatus>().notNull().default('new'),
  reply: text('reply'),
  repliedAt: timestamp('replied_at', { withTimezone: true }),
  repliedBy: uuid('replied_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('feedback_inst_status').on(t.institutionId, t.status, t.createdAt), index('feedback_guardian').on(t.guardianId)]);

/* ---------- ভুল পাসওয়ার্ড/PIN-এর গণনা (neon-update-13.sql) ---------- */
export const authAttempts = pgTable('auth_attempts', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (t) => [index('auth_attempts_expires').on(t.expiresAt)]);
