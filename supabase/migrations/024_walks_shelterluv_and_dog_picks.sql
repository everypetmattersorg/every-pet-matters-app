-- Dog-walk page: ShelterLuv key per program, richer dog info, and dogs a
-- volunteer picks when they sign up.

-- The API key lives in its own table with RLS on and no policies, so only the
-- server (service role) can read it. Staff can read walk_programs, so the key
-- must not go there. Kept apart from shelter_connections on purpose: a row there
-- would also list the shelter's adoptable pets on the Adopt page via cron-sync.
create table if not exists walk_program_secrets (
  program_id          uuid primary key references walk_programs(id) on delete cascade,
  shelterluv_api_key  text,
  updated_date        timestamptz default now()
);
alter table walk_program_secrets enable row level security;
revoke all on walk_program_secrets from anon, authenticated;

alter table walk_programs
  add column if not exists shelterluv_synced_at  timestamptz,
  add column if not exists shelterluv_dog_count  integer,
  add column if not exists shelterluv_error      text;

alter table walk_dogs
  add column if not exists breed              text,
  add column if not exists sex                text,
  add column if not exists age_text           text,
  add column if not exists size               text,
  add column if not exists shelterluv_status  text;

-- Dogs the volunteer would like to walk (chosen at sign-up). dog_ids stays
-- "dogs actually walked" (filled in at check-in).
alter table walk_bookings
  add column if not exists requested_dog_ids uuid[] not null default '{}';
