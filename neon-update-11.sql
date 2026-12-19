-- সনদপত্র, ক্লাস রুটিন, পরীক্ষার রুটিন ও আসন বিন্যাস, অনলাইন পেমেন্ট গেটওয়ে।
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই।
-- না চালালেও বাকি সব আগের মতো চলে; শুধু নতুন পাতাগুলো "ডেটাবেস আপডেট বাকি" দেখায়।

-- সনদপত্রের রেজিস্টার (শিক্ষার্থী মুছলেও রেকর্ড থাকে)
create table if not exists certificates (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id uuid references students(id) on delete set null,
  kind text not null,
  serial text not null,
  code text not null unique,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  issued_on date not null,
  issued_by uuid references users(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now()
);
create unique index if not exists certificates_serial on certificates(institution_id, serial);

-- ক্লাস রুটিন: শাখা × বার × পিরিয়ড
create table if not exists class_routine (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  section_id uuid not null references sections(id) on delete cascade,
  day integer not null,
  period integer not null,
  subject_id uuid references subjects(id) on delete set null,
  teacher_id uuid references memberships(id) on delete set null,
  note text
);
create unique index if not exists class_routine_slot on class_routine(section_id, day, period);
create index if not exists class_routine_teacher on class_routine(teacher_id);

-- পরীক্ষার রুটিন: পরীক্ষা × শ্রেণি × বিষয়
create table if not exists exam_schedule (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  exam_id uuid not null references exams(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  exam_date date not null,
  start_time text,
  end_time text
);
create unique index if not exists exam_schedule_slot on exam_schedule(exam_id, class_id, subject_id);

-- আসন বিন্যাস: কক্ষ ও কোন কোন শ্রেণি
create table if not exists exam_seatplans (
  exam_id uuid primary key references exams(id) on delete cascade,
  institution_id uuid not null references institutions(id) on delete cascade,
  rooms jsonb not null default '[]'::jsonb,
  class_ids jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- অনলাইন পেমেন্ট (গেটওয়ে) — প্রতিটি চেষ্টার খাতা
create table if not exists gateway_payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  tran_id text not null unique,
  amount integer not null,
  invoice_ids jsonb not null default '[]'::jsonb,
  status text not null default 'pending',
  val_id text,
  payment_id uuid references payments(id) on delete set null,
  note text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gateway_payments_student on gateway_payments(institution_id, student_id);
