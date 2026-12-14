-- হিসাবের বাড়তি সুবিধা: ভাউচারে একাধিক লাইন, খরচের আবেদন ও অনুমোদন, শিক্ষার্থী ছাড়া অন্যদের বিল।
-- Neon → SQL Editor → যে ব্রাঞ্চে ওয়েবসাইট চলে সেটা বাছাই করে পুরোটা পেস্ট করে Run। বারবার চালালেও ক্ষতি নেই, আগের কোনো ডেটা বদলায় না।
-- আগে neon-update-7.sql চালানো থাকতে হবে। এটা না চালালেও আগের সব পাতা আগের মতো চলে, শুধু নতুন অংশগুলো "ডেটাবেস আপডেট বাকি" দেখায়।

create table if not exists fin_voucher_items (
  ledger_entry_id uuid primary key references ledger_entries(id) on delete cascade,
  institution_id uuid not null references institutions(id) on delete cascade,
  lines jsonb not null default '[]'::jsonb,
  file_id uuid references files(id) on delete set null
);

create table if not exists fin_voucher_requests (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  type text not null default 'expense',
  category text not null,
  amount integer not null,
  method text not null,
  date date not null,
  payee text,
  note text,
  lines jsonb not null default '[]'::jsonb,
  file_id uuid references files(id) on delete set null,
  status text not null default 'pending',
  requested_by uuid references users(id) on delete set null,
  decided_by uuid references users(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  ledger_entry_id uuid references ledger_entries(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fin_vreq_inst on fin_voucher_requests(institution_id, status);

create table if not exists fin_parties (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name text not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);
create index if not exists fin_parties_inst on fin_parties(institution_id);

create table if not exists fin_bills (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  party_id uuid not null references fin_parties(id),
  bill_no text not null,
  category text not null,
  date date not null,
  due_date date,
  lines jsonb not null default '[]'::jsonb,
  amount integer not null,
  paid integer not null default 0,
  status text not null default 'open',
  note text,
  cancel_reason text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_bills_inst_no on fin_bills(institution_id, bill_no);
create index if not exists fin_bills_inst_date on fin_bills(institution_id, date);

create table if not exists fin_bill_payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  bill_id uuid not null references fin_bills(id) on delete cascade,
  receipt_no text not null,
  amount integer not null,
  method text not null,
  trx_id text,
  paid_on date not null,
  note text,
  ledger_entry_id uuid references ledger_entries(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  received_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_billpay_inst_no on fin_bill_payments(institution_id, receipt_no);
create index if not exists fin_billpay_bill on fin_bill_payments(bill_id);
