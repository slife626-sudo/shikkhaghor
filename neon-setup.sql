-- =====================================================================
-- শিক্ষাঘর — Neon SQL Editor-এ একবার চালানোর সেটআপ
-- (Node ছাড়া: npm run db:push + প্ল্যাটফর্ম অ্যাডমিন তৈরি — একসাথে)
--
-- ব্যবহার:
--   ১. একদম নিচের "আপনার তথ্য" অংশে নাম, মোবাইল আর পাসওয়ার্ড বসান
--   ২. পুরো লেখা কপি করে Neon → SQL Editor-এ পেস্ট করুন → Run
-- একাধিকবার চালালেও ক্ষতি নেই — যা আগে থেকে আছে তা বাদ দিয়ে যায়।
-- এরপর neon-update-2.sql চালান (হোস্টেল, হিফজ, লিল্লাহ বোর্ডিংয়ের টেবিল)।
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE "public"."institution_type" AS ENUM('school', 'college', 'alia', 'qawmi', 'coaching');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."institution_status" AS ENUM('trial', 'active', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."member_role" AS ENUM('admin', 'teacher', 'accountant');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."gender" AS ENUM('male', 'female');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."student_status" AS ENUM('active', 'left', 'graduated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."file_kind" AS ENUM('image', 'pdf');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."file_storage" AS ENUM('blob', 'drive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."invoice_kind" AS ENUM('tuition', 'admission', 'exam', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."attendance_status" AS ENUM('P', 'A', 'L');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."report_status" AS ENUM('pending', 'accepted', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."ledger_type" AS ENUM('income', 'expense');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."audience" AS ENUM('all', 'guardian', 'teacher');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."application_status" AS ENUM('new', 'admitted', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------- প্ল্যাটফর্ম ----------------
CREATE TABLE IF NOT EXISTS "institutions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "name_en" text,
  "type" "institution_type" DEFAULT 'school' NOT NULL,
  "status" "institution_status" DEFAULT 'trial' NOT NULL,
  "eiin" text,
  "address" text,
  "phone" text,
  "email" text,
  "head_name" text,
  "established" integer,
  "logo_file_id" uuid,
  "drive_folder_id" text,
  "site" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "modules" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "institutions_slug_unique" UNIQUE("slug")
);

CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "phone" text,
  "email" text,
  "password_hash" text NOT NULL,
  "is_platform_admin" boolean DEFAULT false NOT NULL,
  "must_change_password" boolean DEFAULT false NOT NULL,
  "session_version" integer DEFAULT 0 NOT NULL,
  "last_login_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "users_phone_unique" UNIQUE("phone"),
  CONSTRAINT "users_email_unique" UNIQUE("email")
);

-- আগের সংস্করণে টেবিল তৈরি হয়ে থাকলে নতুন কলাম যোগ
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "session_version" integer DEFAULT 0 NOT NULL;

CREATE TABLE IF NOT EXISTS "memberships" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "role" "member_role" NOT NULL,
  "designation" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "membership_user_inst" ON "memberships" USING btree ("user_id","institution_id");

CREATE TABLE IF NOT EXISTS "counters" (
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "key" text NOT NULL,
  "value" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "counters_institution_id_key_pk" PRIMARY KEY("institution_id","key")
);

-- ---------------- ফাইল ----------------
CREATE TABLE IF NOT EXISTS "files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid REFERENCES "institutions"("id") ON DELETE cascade,
  "kind" "file_kind" NOT NULL,
  "storage" "file_storage" NOT NULL,
  "key" text NOT NULL,
  "url" text,
  "name" text NOT NULL,
  "mime" text NOT NULL,
  "size" integer DEFAULT 0 NOT NULL,
  "is_public" boolean DEFAULT false NOT NULL,
  "uploaded_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "files_inst" ON "files" USING btree ("institution_id");

-- ---------------- একাডেমিক ----------------
CREATE TABLE IF NOT EXISTS "academic_years" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "is_current" boolean DEFAULT false NOT NULL
);
CREATE INDEX IF NOT EXISTS "years_inst" ON "academic_years" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "classes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "monthly_fee" integer DEFAULT 0 NOT NULL,
  "admission_fee" integer DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "classes_inst" ON "classes" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "sections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "class_id" uuid NOT NULL REFERENCES "classes"("id") ON DELETE cascade,
  "name" text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "section_class_name" ON "sections" USING btree ("class_id","name");

CREATE TABLE IF NOT EXISTS "subjects" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "class_id" uuid NOT NULL REFERENCES "classes"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "full_marks" integer DEFAULT 100 NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "subjects_class" ON "subjects" USING btree ("class_id");

CREATE TABLE IF NOT EXISTS "teacher_assignments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "membership_id" uuid NOT NULL REFERENCES "memberships"("id") ON DELETE cascade,
  "section_id" uuid NOT NULL REFERENCES "sections"("id") ON DELETE cascade,
  "subject_id" uuid REFERENCES "subjects"("id") ON DELETE cascade,
  "is_class_teacher" boolean DEFAULT false NOT NULL
);

-- ---------------- শিক্ষার্থী ও অভিভাবক ----------------
CREATE TABLE IF NOT EXISTS "guardians" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "phone" text NOT NULL,
  "user_id" uuid REFERENCES "users"("id") ON DELETE set null
);
CREATE UNIQUE INDEX IF NOT EXISTS "guardian_inst_phone" ON "guardians" USING btree ("institution_id","phone");

CREATE TABLE IF NOT EXISTS "students" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "year_id" uuid NOT NULL REFERENCES "academic_years"("id"),
  "class_id" uuid NOT NULL REFERENCES "classes"("id"),
  "section_id" uuid NOT NULL REFERENCES "sections"("id"),
  "guardian_id" uuid NOT NULL REFERENCES "guardians"("id"),
  "code" text NOT NULL,
  "roll" integer NOT NULL,
  "name" text NOT NULL,
  "name_en" text,
  "gender" "gender" NOT NULL,
  "dob" date,
  "religion" text,
  "blood_group" text,
  "address" text,
  "photo_file_id" uuid REFERENCES "files"("id") ON DELETE set null,
  "discount_pct" integer DEFAULT 0 NOT NULL,
  "status" "student_status" DEFAULT 'active' NOT NULL,
  "admitted_on" date DEFAULT CURRENT_DATE NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "student_inst_code" ON "students" USING btree ("institution_id","code");
CREATE UNIQUE INDEX IF NOT EXISTS "student_section_roll" ON "students" USING btree ("section_id","year_id","roll");
CREATE INDEX IF NOT EXISTS "students_inst_class" ON "students" USING btree ("institution_id","class_id");

-- ---------------- ফি ----------------
CREATE TABLE IF NOT EXISTS "invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "kind" "invoice_kind" NOT NULL,
  "ref" text NOT NULL,
  "label" text NOT NULL,
  "amount" integer NOT NULL,
  "paid" integer DEFAULT 0 NOT NULL,
  "due_date" date NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "invoice_student_ref" ON "invoices" USING btree ("student_id","ref");
CREATE INDEX IF NOT EXISTS "invoices_inst_due" ON "invoices" USING btree ("institution_id","due_date");

CREATE TABLE IF NOT EXISTS "payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id"),
  "receipt_no" text NOT NULL,
  "amount" integer NOT NULL,
  "method" text NOT NULL,
  "trx_id" text,
  "note" text,
  "paid_on" date DEFAULT CURRENT_DATE NOT NULL,
  "received_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "payment_inst_receipt" ON "payments" USING btree ("institution_id","receipt_no");
CREATE INDEX IF NOT EXISTS "payments_inst_date" ON "payments" USING btree ("institution_id","paid_on");

CREATE TABLE IF NOT EXISTS "payment_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payment_id" uuid NOT NULL REFERENCES "payments"("id") ON DELETE cascade,
  "invoice_id" uuid NOT NULL REFERENCES "invoices"("id"),
  "amount" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "payment_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "amount" integer NOT NULL,
  "method" text NOT NULL,
  "trx_id" text NOT NULL,
  "payer_phone" text,
  "status" "report_status" DEFAULT 'pending' NOT NULL,
  "payment_id" uuid REFERENCES "payments"("id"),
  "reviewed_by" uuid REFERENCES "users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "report_inst_trx" ON "payment_reports" USING btree ("institution_id","trx_id");

CREATE TABLE IF NOT EXISTS "ledger_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "type" "ledger_type" NOT NULL,
  "category" text NOT NULL,
  "amount" integer NOT NULL,
  "method" text DEFAULT 'ক্যাশ' NOT NULL,
  "entry_date" date NOT NULL,
  "note" text,
  "voucher_file_id" uuid REFERENCES "files"("id") ON DELETE set null,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- ---------------- হাজিরা ও পরীক্ষা ----------------
CREATE TABLE IF NOT EXISTS "attendance" (
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "date" date NOT NULL,
  "status" "attendance_status" NOT NULL,
  "marked_by" uuid REFERENCES "users"("id") ON DELETE set null,
  CONSTRAINT "attendance_student_id_date_pk" PRIMARY KEY("student_id","date")
);
CREATE INDEX IF NOT EXISTS "attendance_inst_date" ON "attendance" USING btree ("institution_id","date");

CREATE TABLE IF NOT EXISTS "exams" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "year_id" uuid NOT NULL REFERENCES "academic_years"("id"),
  "name" text NOT NULL,
  "start_date" date,
  "published" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "marks" (
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade,
  "marks" integer NOT NULL,
  "entered_by" uuid REFERENCES "users"("id") ON DELETE set null,
  CONSTRAINT "marks_exam_id_student_id_subject_id_pk" PRIMARY KEY("exam_id","student_id","subject_id")
);

-- ---------------- যোগাযোগ ----------------
CREATE TABLE IF NOT EXISTS "notices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "title" text NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "audience" "audience" DEFAULT 'all' NOT NULL,
  "is_public" boolean DEFAULT true NOT NULL,
  "attachment_file_id" uuid REFERENCES "files"("id") ON DELETE set null,
  "published_on" date DEFAULT CURRENT_DATE NOT NULL,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "notices_inst_date" ON "notices" USING btree ("institution_id","published_on");

CREATE TABLE IF NOT EXISTS "admission_applications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "app_no" text NOT NULL,
  "class_id" uuid NOT NULL REFERENCES "classes"("id"),
  "student_name" text NOT NULL,
  "guardian_name" text NOT NULL,
  "phone" text NOT NULL,
  "data" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" "application_status" DEFAULT 'new' NOT NULL,
  "student_id" uuid REFERENCES "students"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "application_inst_no" ON "admission_applications" USING btree ("institution_id","app_no");

-- =====================================================================
-- আপনার তথ্য — নিচের তিনটা মান বদলান (একক উদ্ধৃতির ' ' ভেতরে)
--   মোবাইল: ইংরেজি অঙ্কে, ১১ সংখ্যা, যেমন 01712345678
--   পাসওয়ার্ড: কমপক্ষে ৮ অক্ষর
-- =====================================================================
INSERT INTO "users" ("name", "phone", "password_hash", "is_platform_admin")
VALUES (
  'প্ল্যাটফর্ম অ্যাডমিন',                    -- আপনার নাম
  '01XXXXXXXXX',                              -- আপনার মোবাইল নম্বর
  crypt('এখানে-পাসওয়ার্ড', gen_salt('bf', 10)),  -- আপনার পাসওয়ার্ড
  true
)
ON CONFLICT ("phone") DO UPDATE
  SET "password_hash" = EXCLUDED."password_hash", "is_platform_admin" = true;

-- ফল দেখুন: নিচে একটা সারি আসা উচিত
SELECT "name", "phone", "is_platform_admin" FROM "users" WHERE "is_platform_admin";
