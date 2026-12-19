/**
 * ডেটাবেস স্কিমা — মাল্টি-টেন্যান্ট।
 * নিয়ম: প্রতিষ্ঠানের প্রতিটি টেবিলে institution_id থাকবে, আর প্রতিটি কোয়েরি সেটা দিয়ে ফিল্টার হবে।
 * টাকার অঙ্ক পূর্ণসংখ্যা (টাকা) হিসেবে রাখা হয়েছে।
 */
import type { StoredConfig } from '../lib/config';
import { relations, sql } from 'drizzle-orm';
import {
  boolean, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

/* ---------------- enums ---------------- */
export const institutionType = pgEnum('institution_type', ['school', 'college', 'alia', 'qawmi', 'coaching']);
export const institutionStatus = pgEnum('institution_status', ['trial', 'active', 'suspended']);
export const memberRole = pgEnum('member_role', ['admin', 'teacher', 'accountant']);
export const gender = pgEnum('gender', ['male', 'female']);
export const studentStatus = pgEnum('student_status', ['active', 'left', 'graduated']);
export const fileKind = pgEnum('file_kind', ['image', 'pdf']);
export const fileStorage = pgEnum('file_storage', ['blob', 'drive']);
export const invoiceKind = pgEnum('invoice_kind', ['tuition', 'admission', 'exam', 'other']);
export const attendanceStatus = pgEnum('attendance_status', ['P', 'A', 'L']);
export const reportStatus = pgEnum('report_status', ['pending', 'accepted', 'rejected']);
export const ledgerType = pgEnum('ledger_type', ['income', 'expense']);
export const audience = pgEnum('audience', ['all', 'guardian', 'teacher']);
export const applicationStatus = pgEnum('application_status', ['new', 'admitted', 'rejected']);
export const hifzQuality = pgEnum('hifz_quality', ['excellent', 'good', 'fair', 'weak']);
export const donationFund = pgEnum('donation_fund', ['lillah', 'zakat', 'sadaqah', 'general']);

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

/* ---------------- প্ল্যাটফর্ম ---------------- */
export type SiteSettings = {
  heroTitle?: string;
  heroSubtitle?: string;
  headMessage?: string;
  color?: string;
  admissionOpen?: boolean;
  showResults?: boolean;
  /** অভিভাবক পোর্টালে টাকা পাঠানোর নির্দেশনা (বিকাশ/নগদ নম্বর ইত্যাদি) */
  paymentNote?: string;
  officeHours?: string;
  /* ---- উন্নত ওয়েবসাইট (অ্যাডমিন → সেটিংস → ওয়েবসাইটের বিষয়বস্তু); jsonb, তাই ডেটাবেস আপডেট লাগে না ---- */
  /** হিরোর ওপরের ছোট লাইন, যেমন "সরকার স্বীকৃত · বোর্ড অধিভুক্ত" */
  heroBadge?: string;
  /** লক্ষ্য / পদ্ধতি / মূল্যবোধ — প্রধানের বাণীর নিচে */
  values?: { title: string; text: string }[];
  /** একাডেমিক বিভাগ */
  programs?: { name: string; level: string; text: string }[];
  /** কেন আমাদের প্রতিষ্ঠান */
  features?: { title: string; text: string }[];
  /** আসন্ন অনুষ্ঠান (date = YYYY-MM-DD) */
  events?: { date: string; title: string }[];
  /** বছরভিত্তিক পাবলিক পরীক্ষার পাসের হার */
  yearlyResults?: { year: number; pct: number }[];
  resultsLabel?: string;
  resultsHeadline?: string;
  /** সংখ্যায় প্রতিষ্ঠান — শিক্ষার্থী ও বছর নিজে থেকে আসে, এগুলো হাতে দিলে দেখায় */
  stats?: { teachers?: number; hafez?: number; passRate?: number };
  gallery?: { fileId: string; url: string; caption: string }[];
  headPhotoUrl?: string;
  /** Google Maps-এর embed লিংক */
  mapEmbed?: string;
  /** আইডি কার্ড (অ্যাডমিন → শিক্ষার্থী → আইডি কার্ড) — স্বাক্ষর, পদবি, মেয়াদ, ভাষা */
  /** অনলাইন পেমেন্ট গেটওয়ের গোপন পাসওয়ার্ড — শুধু সার্ভারে পড়া হয়, কোনো পাতায় দেখানো হয় না */
  gatewaySecret?: string;
  idCard?: { signFileId?: string; signUrl?: string; signTitle?: string; validTill?: string; lang?: 'bn' | 'en'; blood?: boolean };
  facebook?: string;
  youtube?: string;
  admissionSession?: string;
  admissionDeadline?: string;
  /* ---- ভর্তির আবেদন (অ্যাডমিন → অনলাইন ভর্তি → ফর্মের সেটিংস); jsonb, তাই ডেটাবেস আপডেট লাগে না ---- */
  /** আবেদন শুরুর তারিখ (YYYY-MM-DD) */
  admissionStart?: string;
  /** ভর্তি পরীক্ষার তারিখ ও সময় — লেখা হিসেবে, যেমন "২৪ জানুয়ারি, সকাল ৯টা" */
  admissionTestDate?: string;
  /** ফর্মের ওপরে নোটিশ */
  admissionNotice?: string;
  /** নিয়মাবলি — প্রতি লাইনে একটি */
  admissionRules?: string;
  /** শাখা / বিভাগ — প্রতি লাইনে একটি (যেমন বালক শাখা, বালিকা শাখা) */
  admissionBranches?: string;
  /** আবেদন ফি ও পরিশোধের নির্দেশনা */
  admissionFeeNote?: string;
  /** বাধ্যতামূলক কাগজ: 'birth' | 'nid' | 'cert' */
  admissionDocsRequired?: string[];
  admissionPhotoRequired?: boolean;
  /** ছাত্রদের ছবির নির্দেশনা, যেমন "পাঞ্জাবি-টুপি পরা ছবি" */
  admissionPhotoNote?: string;
  /** ফর্মে শিক্ষার্থীর ছবি আপলোড — ডিফল্ট চালু */
  admissionPhotoUpload?: boolean;
  /** ফর্মে কাগজপত্র আপলোড — ডিফল্ট বন্ধ (নিজস্ব হোস্টিং হলে চালু করুন) */
  admissionDocsUpload?: boolean;
  /** ভর্তির সময় যা সাথে আনতে হবে — প্রতি লাইনে একটি; ফর্ম, পাশের বাক্স আর প্রিন্ট কপিতে দেখায় */
  admissionDocsList?: string;
  /** প্রবেশপত্র কখন পাওয়া যাবে: always = আবেদনের সাথেই, roll = অফিস রোল দেওয়ার পর */
  admissionAdmitWhen?: 'always' | 'roll';
  /** প্রতিষ্ঠান-প্রধানের পদবি (যেমন পরিচালক, অধ্যক্ষ, সুপার) — ফাঁকা হলে প্রতিষ্ঠানের ধরন অনুযায়ী */
  headTitle?: string;
  /* ---- হোম পেইজের ওপরের চলমান শিরোনাম ("সর্বশেষ") ---- */
  tickerOn?: boolean;
  /** বাঁ পাশের লেবেল — ডিফল্ট "সর্বশেষ" */
  tickerLabel?: string;
  /** notices = প্রকাশিত নোটিশের শিরোনাম, custom = নিচের লেখা, both = দুটোই */
  tickerSource?: 'notices' | 'custom' | 'both';
  /** প্রতি লাইনে একটি: "লেখা | লিংক (ঐচ্ছিক)" */
  tickerLines?: string;
  tickerSpeed?: 'slow' | 'normal' | 'fast';
  /** প্রধানের বাণী — রিচ টেক্সট (নিরাপদ HTML, src/lib/rich-text.ts দিয়ে যাচাই করা); headMessage-এ একই লেখার সাধারণ রূপ থাকে */
  headMessageHtml?: string;
  /** অ্যাডমিন → সেটিংস → কনফিগারেশন (মডিউল অন/অফ, পরীক্ষার ধরন, ফলাফলের ডিফল্ট, মার্কশিট) — দেখুন src/lib/config.ts */
  config?: StoredConfig;
  /** পরীক্ষার আইডি → পরীক্ষার ধরনের কী (exams টেবিলে কলাম না বাড়িয়ে) */
  examTypeOf?: Record<string, string>;
};

export const institutions = pgTable('institutions', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameEn: text('name_en'),
  type: institutionType('type').notNull().default('school'),
  status: institutionStatus('status').notNull().default('trial'),
  eiin: text('eiin'),
  address: text('address'),
  phone: text('phone'),
  email: text('email'),
  headName: text('head_name'),
  established: integer('established'),
  logoFileId: uuid('logo_file_id'),
  driveFolderId: text('drive_folder_id'),
  site: jsonb('site').$type<SiteSettings>().notNull().default({}),
  modules: jsonb('modules').$type<Record<string, boolean>>().notNull().default({}),
  createdAt: createdAt(),
});

/** প্ল্যাটফর্মের key/value সেটিং — যেমন Drive-এর মূল ফোল্ডার আইডি */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  phone: text('phone').unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash').notNull(),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  /** পাসওয়ার্ড বদলালে বাড়ে — পুরোনো সেশনগুলো বাতিল হয় */
  sessionVersion: integer('session_version').notNull().default(0),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const memberships = pgTable('memberships', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  role: memberRole('role').notNull(),
  designation: text('designation'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('membership_user_inst').on(t.userId, t.institutionId)]);

/** একটা প্রতিষ্ঠানের ধারাবাহিক নম্বর (রসিদ, ভর্তি আবেদন ইত্যাদি) */
export const counters = pgTable('counters', {
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  value: integer('value').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.institutionId, t.key] })]);

/* ---------------- ফাইল (ছবি → Blob, PDF → Drive) ---------------- */
export const files = pgTable('files', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
  kind: fileKind('kind').notNull(),
  storage: fileStorage('storage').notNull(),
  /** Blob হলে pathname, Drive হলে Drive file id */
  key: text('key').notNull(),
  /** শুধু Blob-এর public URL; Drive ফাইলের URL কখনো বাইরে দেওয়া হয় না */
  url: text('url'),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull().default(0),
  isPublic: boolean('is_public').notNull().default(false),
  uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('files_inst').on(t.institutionId)]);

/* ---------------- একাডেমিক ---------------- */
export const academicYears = pgTable('academic_years', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
}, (t) => [index('years_inst').on(t.institutionId)]);

export const classes = pgTable('classes', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  monthlyFee: integer('monthly_fee').notNull().default(0),
  admissionFee: integer('admission_fee').notNull().default(0),
}, (t) => [index('classes_inst').on(t.institutionId)]);

export const sections = pgTable('sections', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
}, (t) => [uniqueIndex('section_class_name').on(t.classId, t.name)]);

export const subjects = pgTable('subjects', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  fullMarks: integer('full_marks').notNull().default(100),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [index('subjects_class').on(t.classId)]);

export const teacherAssignments = pgTable('teacher_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  membershipId: uuid('membership_id').notNull().references(() => memberships.id, { onDelete: 'cascade' }),
  sectionId: uuid('section_id').notNull().references(() => sections.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'cascade' }),
  isClassTeacher: boolean('is_class_teacher').notNull().default(false),
});

/* ---------------- শিক্ষার্থী ও অভিভাবক ---------------- */
export const guardians = pgTable('guardians', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  /** অভিভাবক পোর্টালে লগইনের জন্য — পরের ধাপে */
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [uniqueIndex('guardian_inst_phone').on(t.institutionId, t.phone)]);

export const students = pgTable('students', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  yearId: uuid('year_id').notNull().references(() => academicYears.id),
  classId: uuid('class_id').notNull().references(() => classes.id),
  sectionId: uuid('section_id').notNull().references(() => sections.id),
  guardianId: uuid('guardian_id').notNull().references(() => guardians.id),
  code: text('code').notNull(),
  roll: integer('roll').notNull(),
  name: text('name').notNull(),
  nameEn: text('name_en'),
  gender: gender('gender').notNull(),
  dob: date('dob'),
  religion: text('religion'),
  bloodGroup: text('blood_group'),
  address: text('address'),
  photoFileId: uuid('photo_file_id').references(() => files.id, { onDelete: 'set null' }),
  discountPct: integer('discount_pct').notNull().default(0),
  /** লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী (এতিম / অসচ্ছল) */
  isLillah: boolean('is_lillah').notNull().default(false),
  status: studentStatus('status').notNull().default('active'),
  admittedOn: date('admitted_on').notNull().default(sql`CURRENT_DATE`),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('student_inst_code').on(t.institutionId, t.code),
  uniqueIndex('student_section_roll').on(t.sectionId, t.yearId, t.roll),
  index('students_inst_class').on(t.institutionId, t.classId),
]);

/* ---------------- ফি ---------------- */
export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  kind: invoiceKind('kind').notNull(),
  /** একই চার্জ দুবার যেন না বসে — যেমন tuition-2026-03 */
  ref: text('ref').notNull(),
  label: text('label').notNull(),
  amount: integer('amount').notNull(),
  paid: integer('paid').notNull().default(0),
  dueDate: date('due_date').notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('invoice_student_ref').on(t.studentId, t.ref),
  index('invoices_inst_due').on(t.institutionId, t.dueDate),
]);

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id),
  receiptNo: text('receipt_no').notNull(),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  trxId: text('trx_id'),
  note: text('note'),
  paidOn: date('paid_on').notNull().default(sql`CURRENT_DATE`),
  receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('payment_inst_receipt').on(t.institutionId, t.receiptNo),
  index('payments_inst_date').on(t.institutionId, t.paidOn),
]);

export const paymentLines = pgTable('payment_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  paymentId: uuid('payment_id').notNull().references(() => payments.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id),
  amount: integer('amount').notNull(),
});

/** অভিভাবক বিকাশ/নগদে টাকা পাঠিয়ে TrxID জমা দিলে */
export const paymentReports = pgTable('payment_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  trxId: text('trx_id').notNull(),
  payerPhone: text('payer_phone'),
  status: reportStatus('status').notNull().default('pending'),
  paymentId: uuid('payment_id').references(() => payments.id),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('report_inst_trx').on(t.institutionId, t.trxId)]);

export const ledgerEntries = pgTable('ledger_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  type: ledgerType('type').notNull(),
  category: text('category').notNull(),
  amount: integer('amount').notNull(),
  method: text('method').notNull().default('ক্যাশ'),
  entryDate: date('entry_date').notNull(),
  note: text('note'),
  voucherFileId: uuid('voucher_file_id').references(() => files.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/* ---------------- হাজিরা ও পরীক্ষা ---------------- */
export const attendance = pgTable('attendance', {
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  status: attendanceStatus('status').notNull(),
  markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [primaryKey({ columns: [t.studentId, t.date] }), index('attendance_inst_date').on(t.institutionId, t.date)]);

export const exams = pgTable('exams', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  yearId: uuid('year_id').notNull().references(() => academicYears.id),
  name: text('name').notNull(),
  startDate: date('start_date'),
  published: boolean('published').notNull().default(false),
  createdAt: createdAt(),
});

export const marks = pgTable('marks', {
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  marks: integer('marks').notNull(),
  enteredBy: uuid('entered_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [primaryKey({ columns: [t.examId, t.studentId, t.subjectId] })]);

/* ---------------- যোগাযোগ ---------------- */
export const notices = pgTable('notices', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  audience: audience('audience').notNull().default('all'),
  isPublic: boolean('is_public').notNull().default(true),
  /** সংযুক্ত PDF (Google Drive-এ রাখা) */
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  publishedOn: date('published_on').notNull().default(sql`CURRENT_DATE`),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index('notices_inst_date').on(t.institutionId, t.publishedOn)]);

export const admissionApplications = pgTable('admission_applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  appNo: text('app_no').notNull(),
  classId: uuid('class_id').notNull().references(() => classes.id),
  studentName: text('student_name').notNull(),
  guardianName: text('guardian_name').notNull(),
  phone: text('phone').notNull(),
  data: jsonb('data').$type<Record<string, string>>().notNull().default({}),
  status: applicationStatus('status').notNull().default('new'),
  studentId: uuid('student_id').references(() => students.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('application_inst_no').on(t.institutionId, t.appNo)]);

/* ---------------- হোস্টেল / আবাসিক ---------------- */
export const hostelRooms = pgTable('hostel_rooms', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  capacity: integer('capacity').notNull().default(4),
  monthlyFee: integer('monthly_fee').notNull().default(0),
  note: text('note'),
  createdAt: createdAt(),
}, (t) => [index('rooms_inst').on(t.institutionId)]);

export const hostelResidents = pgTable('hostel_residents', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  roomId: uuid('room_id').notNull().references(() => hostelRooms.id, { onDelete: 'cascade' }),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date'),
  active: boolean('active').notNull().default(true),
}, (t) => [index('residents_inst').on(t.institutionId), index('residents_room').on(t.roomId)]);

/* ---------------- হিফজ বিভাগ: প্রতিদিনের সবক ---------------- */
export const hifzLogs = pgTable('hifz_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  /** নতুন পড়া */
  sabak: text('sabak'),
  /** সাম্প্রতিক পড়ার পুনরাবৃত্তি */
  sabqi: text('sabqi'),
  /** পুরোনো পড়ার পুনরাবৃত্তি */
  amukhta: text('amukhta'),
  /** এ পর্যন্ত মোট মুখস্থ পারা (০–৩০) */
  parasDone: integer('paras_done').notNull().default(0),
  quality: hifzQuality('quality'),
  note: text('note'),
  teacherId: uuid('teacher_id').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [uniqueIndex('hifz_student_date').on(t.studentId, t.date), index('hifz_inst_date').on(t.institutionId, t.date)]);

/* ---------------- লিল্লাহ বোর্ডিং: দাতা ও দান ---------------- */
export const donors = pgTable('donors', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone'),
  address: text('address'),
  createdAt: createdAt(),
}, (t) => [index('donors_inst').on(t.institutionId)]);

export const donations = pgTable('donations', {
  id: uuid('id').primaryKey().defaultRandom(),
  institutionId: uuid('institution_id').notNull().references(() => institutions.id, { onDelete: 'cascade' }),
  donorId: uuid('donor_id').references(() => donors.id, { onDelete: 'set null' }),
  donorName: text('donor_name').notNull(),
  fund: donationFund('fund').notNull().default('lillah'),
  amount: integer('amount').notNull(),
  method: text('method').notNull().default('ক্যাশ'),
  trxId: text('trx_id'),
  receivedOn: date('received_on').notNull(),
  receiptNo: text('receipt_no').notNull(),
  note: text('note'),
  receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('donation_inst_receipt').on(t.institutionId, t.receiptNo), index('donations_inst_date').on(t.institutionId, t.receivedOn)]);

/* ---------------- relations (db.query-র জন্য) ---------------- */
export const institutionsRelations = relations(institutions, ({ one }) => ({
  logo: one(files, { fields: [institutions.logoFileId], references: [files.id] }),
}));
export const classesRelations = relations(classes, ({ many }) => ({ sections: many(sections), subjects: many(subjects) }));
export const sectionsRelations = relations(sections, ({ one }) => ({ class: one(classes, { fields: [sections.classId], references: [classes.id] }) }));
export const subjectsRelations = relations(subjects, ({ one }) => ({ class: one(classes, { fields: [subjects.classId], references: [classes.id] }) }));
export const studentsRelations = relations(students, ({ one, many }) => ({
  class: one(classes, { fields: [students.classId], references: [classes.id] }),
  section: one(sections, { fields: [students.sectionId], references: [sections.id] }),
  guardian: one(guardians, { fields: [students.guardianId], references: [guardians.id] }),
  photo: one(files, { fields: [students.photoFileId], references: [files.id] }),
  invoices: many(invoices),
  payments: many(payments),
}));
export const invoicesRelations = relations(invoices, ({ one }) => ({ student: one(students, { fields: [invoices.studentId], references: [students.id] }) }));
export const paymentsRelations = relations(payments, ({ one, many }) => ({
  student: one(students, { fields: [payments.studentId], references: [students.id] }),
  lines: many(paymentLines),
}));
export const paymentLinesRelations = relations(paymentLines, ({ one }) => ({
  payment: one(payments, { fields: [paymentLines.paymentId], references: [payments.id] }),
  invoice: one(invoices, { fields: [paymentLines.invoiceId], references: [invoices.id] }),
}));
export const paymentReportsRelations = relations(paymentReports, ({ one }) => ({ student: one(students, { fields: [paymentReports.studentId], references: [students.id] }) }));
export const hostelRoomsRelations = relations(hostelRooms, ({ many }) => ({ residents: many(hostelResidents) }));
export const hostelResidentsRelations = relations(hostelResidents, ({ one }) => ({
  room: one(hostelRooms, { fields: [hostelResidents.roomId], references: [hostelRooms.id] }),
  student: one(students, { fields: [hostelResidents.studentId], references: [students.id] }),
}));
export const donationsRelations = relations(donations, ({ one }) => ({ donor: one(donors, { fields: [donations.donorId], references: [donors.id] }) }));
export const noticesRelations = relations(notices, ({ one }) => ({ attachment: one(files, { fields: [notices.attachmentFileId], references: [files.id] }) }));
export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
  institution: one(institutions, { fields: [memberships.institutionId], references: [institutions.id] }),
}));
