-- প্রশ্নব্যাংক ও প্রশ্নপত্র।
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই।
-- না চালালেও বাকি সব আগের মতো চলে; শুধু "প্রশ্নপত্র" পাতা "ডেটাবেস আপডেট বাকি" দেখায়।

create table if not exists qb_questions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  chapter text,
  kind text not null,
  body jsonb not null,
  marks double precision not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qb_questions_subject on qb_questions(institution_id, subject_id, kind);

create table if not exists qp_papers (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  exam_id uuid references exams(id) on delete set null,
  title text not null,
  full_marks double precision not null,
  duration text,
  instructions text,
  sections jsonb not null,
  sets integer not null default 1,
  shuffle_options boolean not null default true,
  seed integer not null,
  status text not null default 'draft',
  created_by uuid references users(id) on delete set null,
  finalized_by uuid references users(id) on delete set null,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qp_papers_inst on qp_papers(institution_id, subject_id);

create table if not exists qp_items (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references qp_papers(id) on delete cascade,
  section_id text not null,
  question_id uuid references qb_questions(id) on delete set null,
  kind text not null,
  body jsonb not null,
  marks double precision not null,
  sort integer not null default 0
);
create index if not exists qp_items_paper on qp_items(paper_id, section_id, sort);
