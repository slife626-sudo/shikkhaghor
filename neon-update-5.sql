-- =====================================================================
-- শিক্ষাঘর — আপডেট ৫: হিসাব কেন্দ্র (উন্নত ফিন্যান্স)
-- নতুন কোড push করার আগে Neon → SQL Editor-এ একবার চালান।
-- একাধিকবার চালালেও ক্ষতি নেই। আগের কোনো টেবিল বা ডেটা বদলায় না।
-- =====================================================================

CREATE TABLE IF NOT EXISTS "fin_heads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "kind" text DEFAULT 'other' NOT NULL,
  "frequency" text DEFAULT 'monthly' NOT NULL,
  "due_day" integer DEFAULT 10 NOT NULL,
  "late_fine" integer DEFAULT 0 NOT NULL,
  "fine_grace_days" integer DEFAULT 0 NOT NULL,
  "apply_student_discount" boolean DEFAULT false NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_heads_inst" ON "fin_heads" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_head_amounts" (
  "head_id" uuid NOT NULL REFERENCES "fin_heads"("id") ON DELETE cascade,
  "class_id" uuid NOT NULL REFERENCES "classes"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "amount" integer NOT NULL,
  CONSTRAINT "fin_head_amounts_head_id_class_id_pk" PRIMARY KEY("head_id","class_id")
);

CREATE TABLE IF NOT EXISTS "fin_concessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "head_id" uuid REFERENCES "fin_heads"("id") ON DELETE cascade,
  "mode" text DEFAULT 'pct' NOT NULL,
  "value" integer NOT NULL,
  "reason" text NOT NULL,
  "from_date" date NOT NULL,
  "to_date" date,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_concessions_student" ON "fin_concessions" USING btree ("student_id");
CREATE INDEX IF NOT EXISTS "fin_concessions_inst" ON "fin_concessions" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_invoice_meta" (
  "invoice_id" uuid PRIMARY KEY NOT NULL REFERENCES "invoices"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "head_id" uuid REFERENCES "fin_heads"("id") ON DELETE set null,
  "period" text NOT NULL,
  "gross" integer NOT NULL,
  "concession" integer DEFAULT 0 NOT NULL,
  "fine_for" uuid REFERENCES "invoices"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "fin_invoice_meta_inst" ON "fin_invoice_meta" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_adjustments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "invoice_id" uuid NOT NULL REFERENCES "invoices"("id") ON DELETE cascade,
  "amount" integer NOT NULL,
  "reason" text NOT NULL,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_adjustments_inst" ON "fin_adjustments" USING btree ("institution_id","created_at");

CREATE TABLE IF NOT EXISTS "fin_voids" (
  "payment_id" uuid PRIMARY KEY NOT NULL REFERENCES "payments"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "original_amount" integer NOT NULL,
  "lines" jsonb NOT NULL,
  "reason" text NOT NULL,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_voids_inst" ON "fin_voids" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "kind" text DEFAULT 'cash' NOT NULL,
  "methods" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "account_no" text,
  "opening_balance" integer DEFAULT 0 NOT NULL,
  "opening_date" date NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_accounts_inst" ON "fin_accounts" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_transfers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "from_account_id" uuid NOT NULL REFERENCES "fin_accounts"("id") ON DELETE cascade,
  "to_account_id" uuid NOT NULL REFERENCES "fin_accounts"("id") ON DELETE cascade,
  "amount" integer NOT NULL,
  "date" date NOT NULL,
  "note" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_transfers_inst_date" ON "fin_transfers" USING btree ("institution_id","date");

CREATE TABLE IF NOT EXISTS "fin_closings" (
  "account_id" uuid NOT NULL REFERENCES "fin_accounts"("id") ON DELETE cascade,
  "date" date NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "expected" integer NOT NULL,
  "counted" integer NOT NULL,
  "note" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fin_closings_account_id_date_pk" PRIMARY KEY("account_id","date")
);

CREATE TABLE IF NOT EXISTS "fin_vouchers" (
  "ledger_entry_id" uuid PRIMARY KEY NOT NULL REFERENCES "ledger_entries"("id") ON DELETE cascade,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "voucher_no" text NOT NULL,
  "payee" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fin_vouchers_inst_no" ON "fin_vouchers" USING btree ("institution_id","voucher_no");

CREATE TABLE IF NOT EXISTS "fin_budgets" (
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "year" integer NOT NULL,
  "type" text NOT NULL,
  "category" text NOT NULL,
  "amount" integer NOT NULL,
  CONSTRAINT "fin_budgets_institution_id_year_type_category_pk" PRIMARY KEY("institution_id","year","type","category")
);

CREATE TABLE IF NOT EXISTS "fin_staff" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "membership_id" uuid REFERENCES "memberships"("id") ON DELETE set null,
  "name" text NOT NULL,
  "designation" text,
  "phone" text,
  "basic" integer DEFAULT 0 NOT NULL,
  "allowances" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "deductions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "pay_account" text,
  "join_date" date,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_staff_inst" ON "fin_staff" USING btree ("institution_id");

CREATE TABLE IF NOT EXISTS "fin_salaries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "staff_id" uuid NOT NULL REFERENCES "fin_staff"("id") ON DELETE cascade,
  "month" text NOT NULL,
  "basic" integer NOT NULL,
  "allowances" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "deductions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "bonus" integer DEFAULT 0 NOT NULL,
  "gross" integer NOT NULL,
  "net" integer NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "paid_on" date,
  "method" text,
  "ledger_entry_id" uuid REFERENCES "ledger_entries"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fin_salaries_staff_month" ON "fin_salaries" USING btree ("staff_id","month");
CREATE INDEX IF NOT EXISTS "fin_salaries_inst_month" ON "fin_salaries" USING btree ("institution_id","month");

CREATE TABLE IF NOT EXISTS "fin_audit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "institution_id" uuid NOT NULL REFERENCES "institutions"("id") ON DELETE cascade,
  "user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "action" text NOT NULL,
  "note" text,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fin_audit_inst" ON "fin_audit" USING btree ("institution_id","created_at");
