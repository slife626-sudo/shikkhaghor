-- =====================================================================
-- শিক্ষাঘর — আপডেট ৪: ফলাফল কেন্দ্র (উন্নত ফলাফল ব্যবস্থা)
-- নতুন কোড push করার আগে Neon → SQL Editor-এ একবার চালান।
-- একাধিকবার চালালেও ক্ষতি নেই। আগের কোনো টেবিল বা ডেটা বদলায় না।
-- =====================================================================

-- প্রতিটি পরীক্ষার নিয়ম ও অনুমোদনের অবস্থা
CREATE TABLE IF NOT EXISTS "result_settings" (
  "exam_id" uuid PRIMARY KEY NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "scale" jsonb NOT NULL,
  "pass_pct" integer DEFAULT 33 NOT NULL,
  "component_pass" boolean DEFAULT true NOT NULL,
  "optional_bonus" double precision DEFAULT 2 NOT NULL,
  "grace_max" integer DEFAULT 0 NOT NULL,
  "grace_subjects" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'entry' NOT NULL,
  "review_until" date,
  "computed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- বিষয়ের ধরন, পূর্ণমান, পাস নম্বর, অংশ (CQ/MCQ/ব্যবহারিক)
CREATE TABLE IF NOT EXISTS "result_subject_rules" (
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "kind" text DEFAULT 'compulsory' NOT NULL,
  "full_marks" integer NOT NULL,
  "pass_marks" integer,
  "components" jsonb DEFAULT '[]'::jsonb NOT NULL,
  CONSTRAINT "result_subject_rules_exam_id_subject_id_pk" PRIMARY KEY("exam_id","subject_id")
);

-- শিক্ষার্থীর ৪র্থ বিষয়
CREATE TABLE IF NOT EXISTS "result_optional_choices" (
  "student_id" uuid PRIMARY KEY NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade
);

-- অংশভিত্তিক নম্বর
CREATE TABLE IF NOT EXISTS "result_entries" (
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade,
  "component" text NOT NULL,
  "marks" double precision,
  "absent" boolean DEFAULT false NOT NULL,
  "entered_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "result_entries_exam_id_student_id_subject_id_component_pk" PRIMARY KEY("exam_id","student_id","subject_id","component")
);
CREATE INDEX IF NOT EXISTS "result_entries_exam_subject" ON "result_entries" USING btree ("exam_id","subject_id");

-- শিক্ষকের নম্বর জমা
CREATE TABLE IF NOT EXISTS "result_submissions" (
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "section_id" uuid NOT NULL REFERENCES "sections"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "submitted_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "result_submissions_exam_id_section_id_subject_id_pk" PRIMARY KEY("exam_id","section_id","subject_id")
);

-- হিসাব করা ফল
CREATE TABLE IF NOT EXISTS "result_records" (
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "class_id" uuid NOT NULL REFERENCES "classes"("id") ON DELETE cascade,
  "section_id" uuid NOT NULL REFERENCES "sections"("id") ON DELETE cascade,
  "total" double precision DEFAULT 0 NOT NULL,
  "full_total" integer DEFAULT 0 NOT NULL,
  "gpa" double precision,
  "gpa_plain" double precision,
  "letter" text,
  "status" text NOT NULL,
  "failed_count" integer DEFAULT 0 NOT NULL,
  "grace_used" double precision DEFAULT 0 NOT NULL,
  "merit_class" integer,
  "merit_section" integer,
  "detail" jsonb NOT NULL,
  "verify_code" text NOT NULL,
  "computed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "result_records_exam_id_student_id_pk" PRIMARY KEY("exam_id","student_id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "result_records_verify" ON "result_records" USING btree ("verify_code");
CREATE INDEX IF NOT EXISTS "result_records_exam_class" ON "result_records" USING btree ("exam_id","class_id");

-- অডিট লগ
CREATE TABLE IF NOT EXISTS "result_audit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "exam_id" uuid REFERENCES "exams"("id") ON DELETE cascade,
  "user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "action" text NOT NULL,
  "note" text,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "result_audit_exam" ON "result_audit" USING btree ("exam_id","created_at");

-- পুনঃনিরীক্ষণ
CREATE TABLE IF NOT EXISTS "result_reviews" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "subject_id" uuid NOT NULL REFERENCES "subjects"("id") ON DELETE cascade,
  "requested_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "reason" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "old_total" double precision,
  "new_total" double precision,
  "response" text,
  "reviewed_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "reviewed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "result_reviews_exam" ON "result_reviews" USING btree ("exam_id");
CREATE INDEX IF NOT EXISTS "result_reviews_student" ON "result_reviews" USING btree ("student_id");

-- সম্মিলিত (বার্ষিক) ফল
CREATE TABLE IF NOT EXISTS "result_combos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "year_id" uuid NOT NULL REFERENCES "academic_years"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "parts" jsonb NOT NULL,
  "promote_max_fail" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "result_combos_inst" ON "result_combos" USING btree ("institution_id");
