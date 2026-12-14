-- বর্ষ সমাপনী ও উন্নীতকরণ: প্রতি বছরের শ্রেণি-রোলের ইতিহাস আর বছর বন্ধের খাতা।
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই, আগের কোনো ডেটা বদলায় না।
-- এটা না চালালেও আগের সব পাতা আগের মতো চলে; শুধু "বর্ষ সমাপনী" পাতা "ডেটাবেস আপডেট বাকি" দেখায়।

create table if not exists student_years (
  student_id uuid not null references students(id) on delete cascade,
  year_id uuid not null references academic_years(id) on delete cascade,
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  section_id uuid not null references sections(id) on delete cascade,
  roll integer not null,
  outcome text not null,
  created_at timestamptz not null default now(),
  primary key (student_id, year_id)
);
create index if not exists student_years_year_class on student_years(year_id, class_id);

create table if not exists year_closings (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  from_year_id uuid not null references academic_years(id) on delete cascade,
  to_year_id uuid references academic_years(id) on delete set null,
  to_year_name text not null,
  summary jsonb not null,
  by_user uuid references users(id) on delete set null,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists year_closings_inst on year_closings(institution_id);
