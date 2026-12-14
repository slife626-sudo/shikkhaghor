-- টাকার লেনদেন সম্পাদনা ও বাতিল: বাতিল করা আয়-ব্যয়/ভাউচার, স্থানান্তর ও দান এখানে কারণসহ থাকে, ফেরত আনা যায়।
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই, আগের কোনো ডেটা বদলায় না।

create table if not exists fin_trash (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  kind text not null,
  record_id uuid not null,
  label text not null,
  amount integer not null,
  record_date date,
  data jsonb not null,
  reason text not null,
  deleted_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fin_trash_inst on fin_trash(institution_id, created_at);
create unique index if not exists fin_trash_record on fin_trash(kind, record_id);
