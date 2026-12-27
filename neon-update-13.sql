-- শিক্ষাঘর — আপডেট ১৩: ভুল পাসওয়ার্ড ও PIN-এর সীমা
-- Neon SQL Editor-এ একবার চালান। দুবার চালালেও ক্ষতি নেই। আগের কোনো তথ্য বদলায় না।
-- না চালালে লগইন আগের মতোই চলে, শুধু ভুল পাসওয়ার্ডের সীমাটা কাজ করে না।

create table if not exists auth_attempts (
  key text primary key,
  count integer not null default 0,
  expires_at timestamptz not null
);
create index if not exists auth_attempts_expires on auth_attempts (expires_at);
