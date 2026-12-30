-- Counts API calls so public routes can be rate limited. Server-side use only.
create table if not exists public.api_usage (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (key, window_start)
);
alter table public.api_usage enable row level security;
revoke all on public.api_usage from anon, authenticated;

create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  delete from public.api_usage where window_start < now() - interval '2 days';
  insert into public.api_usage as u (key, window_start) values (p_key, v_window)
  on conflict (key, window_start) do update set hits = u.hits + 1
  returning hits into v_hits;
  return v_hits;
end;
$$;
revoke execute on function public.hit_rate_limit(text, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer) to service_role;

-- Users can edit their own profile, which included their role. Only an admin may grant admin.
create or replace function public.block_self_promotion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'admin'
     and (tg_op = 'INSERT' or old.role is distinct from 'admin')
     and coalesce(auth.role(), '') in ('anon', 'authenticated')
     and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  then
    raise exception 'Only an admin can grant the admin role';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_block_self_promotion on public.profiles;
create trigger profiles_block_self_promotion
  before insert or update on public.profiles
  for each row execute function public.block_self_promotion();
