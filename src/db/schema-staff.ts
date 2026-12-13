/**
 * কর্মচারী হাজিরা — নির্দিষ্ট লোকেশনে গিয়ে নিজের মোবাইলে চেক-ইন / চেক-আউট।
 * Neon-এ টেবিল তৈরি: neon-update-6.sql (অথবা npm run db:push)।
 * সময় সবসময় সার্ভারের ঘড়ি থেকে নেওয়া হয় (মোবাইলের ঘড়ি নয়)।
 */
import { boolean, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { institutions, memberships, users } from './schema';

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

/** হাজিরার লোকেশন (ক্যাম্পাস / শাখা) — এই বৃত্তের ভেতরে থাকলেই হাজিরা নেওয়া যায় */
export const saSites = pgTable('sa_sites', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  /** মিটার */
  radius: integer('radius').notNull().default(100),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index('sa_sites_inst').on(t.institutionId)]);

/** শিফট — শুরু/শেষ সময়, দেরির ছাড়, সাপ্তাহিক ছুটি (০ = রবি … ৫ = শুক্র, ৬ = শনি) */
export const saShifts = pgTable('sa_shifts', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  start: text('start_time').notNull().default('08:00'),
  end: text('end_time').notNull().default('16:00'),
  graceMin: integer('grace_min').notNull().default(10),
  weeklyOff: jsonb('weekly_off').$type<number[]>().notNull().default([5]),
  createdAt: createdAt(),
}, (t) => [index('sa_shifts_inst').on(t.institutionId)]);

/** হাজিরা দেন এমন কর্মী — লগইন থাকুক বা না থাকুক (দারোয়ান, বাবুর্চি ইত্যাদি) */
export const saMembers = pgTable('sa_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  /** সিস্টেমে লগইন থাকলে — তখন লগইন করেই হাজিরা দিতে পারেন */
  membershipId: uuid('membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  name: text('name').notNull(),
  designation: text('designation'),
  phone: text('phone'),
  pinHash: text('pin_hash'),
  /** PIN বা মোবাইল রিসেট করলে বাড়ে — পুরোনো মোবাইলের লগইন বাতিল হয় */
  pinVersion: integer('pin_version').notNull().default(0),
  /** যে মোবাইলে নিবন্ধিত (মোবাইল-লক চালু থাকলে) */
  deviceId: text('device_id'),
  siteId: uuid('site_id').references(() => saSites.id, { onDelete: 'set null' }),
  shiftId: uuid('shift_id').references(() => saShifts.id, { onDelete: 'set null' }),
  joinDate: date('join_date'),
  leaveDate: date('leave_date'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('sa_members_code').on(t.institutionId, t.code), index('sa_members_ms').on(t.membershipId)]);

/** দৈনিক হাজিরা — প্রতি কর্মীর প্রতি দিনে একটি সারি */
export const saLogs = pgTable('sa_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  memberId: uuid('member_id').notNull().references(() => saMembers.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  inAt: timestamp('in_at', { withTimezone: true }),
  outAt: timestamp('out_at', { withTimezone: true }),
  inLat: doublePrecision('in_lat'), inLng: doublePrecision('in_lng'), inAcc: integer('in_acc'), inDist: integer('in_dist'),
  outLat: doublePrecision('out_lat'), outLng: doublePrecision('out_lng'), outAcc: integer('out_acc'), outDist: integer('out_dist'),
  siteId: uuid('site_id').references(() => saSites.id, { onDelete: 'set null' }),
  /** mobile | manual */
  source: text('source').notNull().default('mobile'),
  note: text('note'),
  editedBy: uuid('edited_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('sa_logs_day').on(t.memberId, t.date), index('sa_logs_inst_date').on(t.institutionId, t.date)]);

/** ছুটি — কর্মীর আবেদন বা অ্যাডমিনের দেওয়া */
export const saLeaves = pgTable('sa_leaves', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  memberId: uuid('member_id').notNull().references(() => saMembers.id, { onDelete: 'cascade' }),
  from: date('d_from').notNull(),
  to: date('d_to').notNull(),
  type: text('type').notNull(),
  reason: text('reason'),
  /** pending | approved | rejected */
  status: text('status').notNull().default('pending'),
  note: text('note'),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('sa_leaves_member').on(t.memberId)]);

/** সরকারি / প্রতিষ্ঠানের ছুটি (তারিখের পরিসীমা) */
export const saHolidays = pgTable('sa_holidays', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  from: date('d_from').notNull(),
  to: date('d_to').notNull(),
  name: text('name').notNull(),
  createdAt: createdAt(),
}, (t) => [index('sa_holidays_inst').on(t.institutionId)]);
