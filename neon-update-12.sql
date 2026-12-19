-- শিক্ষাঘর — আপডেট ১২: অভিভাবকের মতামত ও অভিযোগ
-- Neon SQL Editor-এ একবার চালান। দুবার চালালেও ক্ষতি নেই। আগের কোনো তথ্য বদলায় না।

create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  -- পোর্টাল থেকে এলে অভিভাবক ও সন্তান (উত্তর পোর্টালে দেখানোর জন্য); ওয়েবসাইট থেকে এলে ফাঁকা
  guardian_id uuid references guardians(id) on delete set null,
  student_id uuid references students(id) on delete set null,
  source text not null default 'portal',
  category text not null default 'other',
  message text not null,
  anonymous boolean not null default false,
  name text,
  phone text,
  status text not null default 'new',
  reply text,
  replied_at timestamptz,
  replied_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists feedback_inst_status on feedback (institution_id, status, created_at);
create index if not exists feedback_guardian on feedback (guardian_id);
