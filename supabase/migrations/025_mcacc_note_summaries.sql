-- AI summaries of MCACC priority notes, plus facts copied from the shelter page
alter table public.adoptable_pets
  add column if not exists notes_summary jsonb,
  add column if not exists notes_hash text,
  add column if not exists shelter_level text,
  add column if not exists bite_history text,
  add column if not exists foster_status text;
