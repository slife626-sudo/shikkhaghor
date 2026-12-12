-- =====================================================================
-- শিক্ষাঘর — আপডেট ২: হোস্টেল, হিফজ বিভাগ, লিল্লাহ বোর্ডিং
-- নতুন কোড push করার আগে Neon → SQL Editor-এ একবার চালান।
-- একাধিকবার চালালেও ক্ষতি নেই।
-- =====================================================================

-- লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী চিহ্নিত করার কলাম
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "is_lillah" boolean DEFAULT false NOT NULL;

DO $$ BEGIN
  CREATE TYPE "public"."hifz_quality" AS ENUM('excellent', 'good', 'fair', 'weak');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."donation_fund" AS ENUM('lillah', 'zakat', 'sadaqah', 'general');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- হোস্টেল
CREATE TABLE IF NOT EXISTS "hostel_rooms" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "capacity" integer DEFAULT 4 NOT NULL,
  "monthly_fee" integer DEFAULT 0 NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "rooms_inst" ON "hostel_rooms" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "hostel_residents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "room_id" uuid NOT NULL REFERENCES "hostel_rooms"("id") ON DELETE cascade,
  "from_date" date NOT NULL,
  "to_date" date,
  "active" boolean DEFAULT true NOT NULL
);
CREATE INDEX IF NOT EXISTS "residents_inst" ON "hostel_residents" USING btree ("institution_id");
CREATE INDEX IF NOT EXISTS "residents_room" ON "hostel_residents" USING btree ("room_id");

-- হিফজ বিভাগ
CREATE TABLE IF NOT EXISTS "hifz_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "date" date NOT NULL,
  "sabak" text,
  "sabqi" text,
  "amukhta" text,
  "paras_done" integer DEFAULT 0 NOT NULL,
  "quality" "hifz_quality",
  "note" text,
  "teacher_id" uuid REFERENCES "users"("id") ON DELETE set null
);
CREATE UNIQUE INDEX IF NOT EXISTS "hifz_student_date" ON "hifz_logs" USING btree ("student_id","date");
CREATE INDEX IF NOT EXISTS "hifz_inst_date" ON "hifz_logs" USING btree ("institution_id","date");

-- লিল্লাহ বোর্ডিং: দাতা ও দান
CREATE TABLE IF NOT EXISTS "donors" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "phone" text,
  "address" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "donors_inst" ON "donors" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "donations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "donor_id" uuid REFERENCES "donors"("id") ON DELETE set null,
  "donor_name" text NOT NULL,
  "fund" "donation_fund" DEFAULT 'lillah' NOT NULL,
  "amount" integer NOT NULL,
  "method" text DEFAULT 'ক্যাশ' NOT NULL,
  "trx_id" text,
  "received_on" date NOT NULL,
  "receipt_no" text NOT NULL,
  "note" text,
  "received_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "donation_inst_receipt" ON "donations" USING btree ("institution_id","receipt_no");
CREATE INDEX IF NOT EXISTS "donations_inst_date" ON "donations" USING btree ("institution_id","received_on");

SELECT 'আপডেট ২ সম্পন্ন' AS result;
