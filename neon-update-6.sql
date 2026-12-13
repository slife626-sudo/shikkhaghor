-- কর্মচারী হাজিরা (নির্দিষ্ট লোকেশনে মোবাইলে চেক-ইন/চেক-আউট)
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই, আগের কোনো ডেটা বদলায় না।

create table if not exists sa_sites (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  radius integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists sa_sites_inst on sa_sites(institution_id);

create table if not exists sa_shifts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name text not null,
  start_time text not null default '08:00',
  end_time text not null default '16:00',
  grace_min integer not null default 10,
  weekly_off jsonb not null default '[5]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sa_shifts_inst on sa_shifts(institution_id);

create table if not exists sa_members (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  membership_id uuid references memberships(id) on delete set null,
  code text not null,
  name text not null,
  designation text,
  phone text,
  pin_hash text,
  pin_version integer not null default 0,
  device_id text,
  site_id uuid references sa_sites(id) on delete set null,
  shift_id uuid references sa_shifts(id) on delete set null,
  join_date date,
  leave_date date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists sa_members_code on sa_members(institution_id, code);
create index if not exists sa_members_ms on sa_members(membership_id);

create table if not exists sa_logs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  member_id uuid not null references sa_members(id) on delete cascade,
  date date not null,
  in_at timestamptz,
  out_at timestamptz,
  in_lat double precision, in_lng double precision, in_acc integer, in_dist integer,
  out_lat double precision, out_lng double precision, out_acc integer, out_dist integer,
  site_id uuid references sa_sites(id) on delete set null,
  source text not null default 'mobile',
  note text,
  edited_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index if not exists sa_logs_day on sa_logs(member_id, date);
create index if not exists sa_logs_inst_date on sa_logs(institution_id, date);

create table if not exists sa_leaves (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  member_id uuid not null references sa_members(id) on delete cascade,
  d_from date not null,
  d_to date not null,
  type text not null,
  reason text,
  status text not null default 'pending',
  note text,
  decided_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sa_leaves_member on sa_leaves(member_id);

create table if not exists sa_holidays (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  d_from date not null,
  d_to date not null,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists sa_holidays_inst on sa_holidays(institution_id);
