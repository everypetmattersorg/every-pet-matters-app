-- Dog-walk volunteer booking (first program: ACO at Snowflake).
-- All public reads/writes go through /api/walks with the service role, so
-- volunteer contact info is never exposed to the browser. RLS is on with no
-- anon policies; admins read/write through the API too.

create table if not exists walk_programs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  memo text,                       -- note shown at the top of the page
  address text,
  timezone text not null default 'America/Phoenix',
  -- weekday (0=Sun..6=Sat) -> list of sessions
  schedule jsonb not null default '{}'::jsonb,
  booking_window_days int not null default 14,
  waiver_text text not null,
  waiver_version int not null default 1,
  admin_emails text[] not null default '{}',   -- staff who can use the admin view
  notify_emails text[] not null default '{}',  -- staff emailed on each new sign-up
  shelter_connection_id uuid references shelter_connections(id) on delete set null,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create table if not exists walk_dogs (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references walk_programs(id) on delete cascade,
  name text not null,
  photo_url text,
  notes text,                      -- e.g. "strong puller, no other dogs"
  shelterluv_id text,
  active boolean not null default true,
  sort_order int not null default 0,
  created_date timestamptz not null default now(),
  unique (program_id, shelterluv_id)
);

create table if not exists walk_volunteers (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references walk_programs(id) on delete cascade,
  name text not null,
  email text not null,
  phone text,                      -- E.164, only used server-side for texts
  sms_opt_in boolean not null default false,
  waiver_accepted_at timestamptz,
  waiver_version int,
  waiver_signature text,           -- typed full name
  waiver_ip text,
  created_date timestamptz not null default now()
);
create unique index if not exists walk_volunteers_program_email
  on walk_volunteers (program_id, lower(email));

create table if not exists walk_bookings (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references walk_programs(id) on delete cascade,
  volunteer_id uuid not null references walk_volunteers(id) on delete cascade,
  walk_date date not null,
  session_key text not null,       -- e.g. "am" / "pm"
  start_time time not null,
  end_time time not null,
  status text not null default 'booked' check (status in ('booked','cancelled','completed','no_show')),
  token uuid not null default gen_random_uuid() unique,  -- private link for check-in / cancel
  dog_ids uuid[] not null default '{}',
  dogs_other text,
  hours numeric(4,2),
  checked_in_at timestamptz,
  reminder_sent_at timestamptz,
  followup_sent_at timestamptz,
  created_date timestamptz not null default now()
);
create index if not exists walk_bookings_program_date on walk_bookings (program_id, walk_date);
create unique index if not exists walk_bookings_one_per_session
  on walk_bookings (volunteer_id, walk_date, session_key) where status <> 'cancelled';

alter table walk_programs enable row level security;
alter table walk_dogs enable row level security;
alter table walk_volunteers enable row level security;
alter table walk_bookings enable row level security;

insert into walk_programs (slug, name, memo, timezone, schedule, waiver_text, admin_emails, notify_emails)
values (
  'snowflake-aco',
  'ACO at Snowflake — Dog Walking',
  'Thank you for helping our dogs! Please check in at the front desk when you arrive. Walks happen during open hours only.',
  'America/Phoenix',
  '{
    "1": [{"key":"am","label":"Morning","start":"09:00","end":"11:30","capacity":4},
          {"key":"pm","label":"Afternoon","start":"13:00","end":"15:30","capacity":4}],
    "2": [{"key":"am","label":"Morning","start":"09:00","end":"11:30","capacity":4},
          {"key":"pm","label":"Afternoon","start":"13:00","end":"15:30","capacity":4}],
    "3": [{"key":"am","label":"Morning","start":"09:00","end":"11:30","capacity":4},
          {"key":"pm","label":"Afternoon","start":"13:00","end":"15:30","capacity":4}],
    "4": [{"key":"am","label":"Morning","start":"09:00","end":"11:00","capacity":4}]
  }'::jsonb,
  E'VOLUNTEER RELEASE AND WAIVER OF LIABILITY — PLACEHOLDER, HAVE THIS REVIEWED BEFORE USE\n\n'
  '1. I am volunteering to walk shelter dogs at my own choice and without pay.\n'
  '2. I understand shelter dogs may have unknown histories and may pull, jump, scratch, or bite, and that walking them carries a risk of injury to me or my property.\n'
  '3. I will follow all staff instructions, use only the equipment provided, keep dogs on leash at all times, and not let dogs interact with other dogs or people unless staff say it is OK.\n'
  '4. I will report any injury, bite, escape, or concern to staff right away.\n'
  '5. I accept these risks and release the shelter, the town, its staff, and Every Pet Matters from claims for injury or loss arising from my volunteering, except where caused by their gross negligence.\n'
  '6. I am at least 18 years old (or a parent/guardian has signed for me), and I am physically able to walk a dog.\n'
  '7. I agree my name may be used to record my volunteer hours.',
  '{}', '{}'
)
on conflict (slug) do nothing;
