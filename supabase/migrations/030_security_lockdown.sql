-- Security lockdown: real admin/owner checks in place of rules that were open to everyone.

-- ── Helpers (the private schema is not reachable through the API) ───────────
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.jwt_email() returns text
language sql stable set search_path = '' as $$
  select nullif(lower(auth.jwt() ->> 'email'), '')
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
$$;

-- Lower-case names (and ids) of organizations the caller runs
create or replace function private.my_org_names() returns setof text
language sql stable security definer set search_path = '' as $$
  select v from public.rescues r, lateral (values (lower(trim(r.name))), (r.id::text)) as t(v)
   where r.created_by = auth.uid() or lower(r.email) = private.jwt_email()
  union
  select lower(trim(c.shelter_name)) from public.shelter_connections c
   where c.user_profile_id = auth.uid()
      or (c.user_profile_id is null and lower(c.contact_email) = private.jwt_email())
$$;

create or replace function private.my_run_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.transport_runs r
   where auth.uid() is not null and (r.created_by = auth.uid()::text or lower(r.created_by) = private.jwt_email())
$$;

-- Animals from the caller's organization travelling on someone else's run
create or replace function private.my_transport_animal_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.transport_animals a
   where lower(trim(a.rescue_name)) in (select private.my_org_names())
$$;

create or replace function private.joined_run_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.run_id from public.transport_animals a
   where lower(trim(a.rescue_name)) in (select private.my_org_names())
$$;

grant execute on all functions in schema private to anon, authenticated, service_role;

-- ── Pets ────────────────────────────────────────────────────────────────────
drop policy if exists "Admins can insert pets" on public.pets;
drop policy if exists "Admins can update pets" on public.pets;
drop policy if exists "public_read_pets" on public.pets;
drop policy if exists "Pets are publicly readable" on public.pets;

create policy "Visible pets are publicly readable" on public.pets for select
  using (hidden_from_public is not true or (select private.is_admin())
    or created_by = (select auth.uid())
    or lower(trim(source)) in (select private.my_org_names())
    or lower(trim(rescue_name)) in (select private.my_org_names()));

create policy "Admins manage pets" on public.pets for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Organizations add their own pets" on public.pets for insert to authenticated
  with check (
    (lower(trim(source)) in (select private.my_org_names()) or lower(trim(rescue_name)) in (select private.my_org_names()))
    and (coalesce(lower(trim(source)), '') in ('', 'manual') or lower(trim(source)) in (select private.my_org_names()))
    and (coalesce(trim(rescue_name), '') = '' or lower(trim(rescue_name)) in (select private.my_org_names())));

create policy "Organizations edit their own pets" on public.pets for update to authenticated
  using (created_by = (select auth.uid())
    or lower(trim(source)) in (select private.my_org_names())
    or lower(trim(rescue_name)) in (select private.my_org_names()))
  with check (
    (coalesce(lower(trim(source)), '') in ('', 'manual') or lower(trim(source)) in (select private.my_org_names()))
    and (coalesce(trim(rescue_name), '') = '' or lower(trim(rescue_name)) in (select private.my_org_names())));

-- Pets belong to an organization by name, so nobody may take a name that is already in use
create unique index if not exists rescues_name_unique on public.rescues (lower(trim(name)));

create or replace function public.protect_rescue_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and not private.is_admin()
     and (tg_op = 'INSERT' or lower(trim(new.name)) is distinct from lower(trim(old.name)))
     and lower(trim(new.name)) not in (select private.my_org_names())
     and (exists (select 1 from public.shelter_connections c where lower(trim(c.shelter_name)) = lower(trim(new.name)))
       or exists (select 1 from public.pets p where lower(trim(new.name)) in (lower(trim(p.source)), lower(trim(p.rescue_name))))
       or exists (select 1 from public.adoptable_pets a where lower(trim(new.name)) in (lower(trim(a.source)), lower(trim(a.rescue_name)))))
  then
    raise exception 'That organization is already on Every Pet Matters. Please contact us to get access.';
  end if;
  return new;
end $$;
drop trigger if exists rescues_protect_name on public.rescues;
create trigger rescues_protect_name before insert or update on public.rescues
  for each row execute function public.protect_rescue_name();

-- ── User accounts ───────────────────────────────────────────────────────────
drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Admins read all profiles" on public.profiles for select to authenticated
  using ((select private.is_admin()));

-- What other people may see of members who chose to share: no email, phone or address
create or replace function public.member_profiles(p_id uuid default null)
returns table (id uuid, full_name text, display_name text, bio text, avatar_url text, banner_url text, city text, state text,
  website text, user_type text, services_offered text, featured_pet_ids jsonb, created_date timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.display_name, p.bio, p.avatar_url, p.banner_url, p.city, p.state,
    p.website, p.user_type::text, p.services_offered::text, p.featured_pet_ids, p.created_date
  from public.profiles p
  where p.share_profile and (p_id is null or p.id = p_id)
  order by p.created_date desc
$$;

-- The email on a profile must be the account's real one: other rules used to trust it
create or replace function public.block_self_promotion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not private.is_admin() then
    if new.role = 'admin' and (tg_op = 'INSERT' or old.role is distinct from 'admin') then
      raise exception 'Only an admin can grant the admin role';
    end if;
    new.email := coalesce(auth.jwt() ->> 'email', new.email);
  end if;
  return new;
end $$;

-- This view reads the sign-in system; admins only
create or replace view public.profiles_with_auth as
 select p.id, p.email, p.full_name, p.role, p.terms_accepted, p.profile_complete, p.onboarding_complete, p.org_type, p.display_name,
    p.bio, p.avatar_url, p.phone, p.city, p.state, p.website, p.created_date, p.updated_date, p.title, p.affiliated_organization,
    p.organization_address, p.user_type, p.banner_url, p.featured_pet_ids, p.volunteer_shelter, p.user_types, p.nonprofit_status,
    p.share_profile, p.capacity, p.certifications, p.services_offered, p.shelter_license, p.specializations, p.years_experience,
    p.preferences, u.last_sign_in_at, u.created_at as auth_created_at
   from public.profiles p join auth.users u on u.id = p.id
  where private.is_admin();
revoke all on public.profiles_with_auth from anon, authenticated;
grant select on public.profiles_with_auth to authenticated;

-- ── Shelter connections (these hold API keys) ───────────────────────────────
drop policy if exists "Users can view their own connection" on public.shelter_connections;
create policy "Users can view their own connection" on public.shelter_connections for select to authenticated
  using (user_profile_id = (select auth.uid())
    or (user_profile_id is null and lower(contact_email) = (select private.jwt_email())));

-- ── Transport ───────────────────────────────────────────────────────────────
drop policy if exists transport_runs_read on public.transport_runs;
drop policy if exists transport_runs_insert on public.transport_runs;
drop policy if exists transport_runs_update on public.transport_runs;
drop policy if exists transport_runs_delete on public.transport_runs;
create policy "Admins manage runs" on public.transport_runs for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Organizers and participants read runs" on public.transport_runs for select to authenticated
  using (created_by = (select auth.uid())::text or lower(created_by) = (select private.jwt_email()) or id in (select private.joined_run_ids()));
create policy "Organizations create runs" on public.transport_runs for insert to authenticated
  with check ((created_by = (select auth.uid())::text or lower(created_by) = (select private.jwt_email()))
    and exists (select private.my_org_names()));
create policy "Organizers update runs" on public.transport_runs for update to authenticated
  using (created_by = (select auth.uid())::text or lower(created_by) = (select private.jwt_email()))
  with check (created_by = (select auth.uid())::text or lower(created_by) = (select private.jwt_email()));
create policy "Organizers delete runs" on public.transport_runs for delete to authenticated
  using (created_by = (select auth.uid())::text or lower(created_by) = (select private.jwt_email()));

drop policy if exists transport_animals_read on public.transport_animals;
drop policy if exists transport_animals_insert on public.transport_animals;
drop policy if exists transport_animals_update on public.transport_animals;
drop policy if exists transport_animals_delete on public.transport_animals;
create policy "Organizers manage run animals" on public.transport_animals for all to authenticated
  using ((select private.is_admin()) or run_id in (select private.my_run_ids()))
  with check ((select private.is_admin()) or run_id in (select private.my_run_ids()));
create policy "Rescues read their animals on runs" on public.transport_animals for select to authenticated
  using (lower(trim(rescue_name)) in (select private.my_org_names()));
create policy "Rescues confirm their animals on runs" on public.transport_animals for update to authenticated
  using (lower(trim(rescue_name)) in (select private.my_org_names()))
  with check (lower(trim(rescue_name)) in (select private.my_org_names()) and run_id in (select private.joined_run_ids()));

drop policy if exists "Run owner can manage legs" on public.transport_legs;
drop policy if exists "Public can read legs" on public.transport_legs;
create policy "Organizers manage legs" on public.transport_legs for all to authenticated
  using ((select private.is_admin()) or run_id in (select private.my_run_ids()))
  with check ((select private.is_admin()) or run_id in (select private.my_run_ids()));
create policy "Participants read legs" on public.transport_legs for select to authenticated
  using (run_id in (select private.joined_run_ids()));

drop policy if exists "Anyone can sign up" on public.transport_volunteer_signups;
drop policy if exists "Public can read signups for a run" on public.transport_volunteer_signups;
drop policy if exists "Run owner can update signups" on public.transport_volunteer_signups;
create policy "Anyone can sign up" on public.transport_volunteer_signups for insert
  with check (status = 'pending' and leg_id is null and (user_id is null or user_id = (select auth.uid())));
create policy "Organizers manage signups" on public.transport_volunteer_signups for all to authenticated
  using ((select private.is_admin()) or run_id in (select private.my_run_ids()))
  with check ((select private.is_admin()) or run_id in (select private.my_run_ids()));

drop policy if exists "Anyone can delete transport animal docs" on public.transport_animal_docs;
drop policy if exists "Anyone can insert transport animal docs" on public.transport_animal_docs;
drop policy if exists "Public read transport animal docs" on public.transport_animal_docs;
create policy "Organizers manage animal docs" on public.transport_animal_docs for all to authenticated
  using ((select private.is_admin()) or run_id in (select private.my_run_ids()))
  with check ((select private.is_admin()) or run_id in (select private.my_run_ids()));
create policy "Rescues manage docs for their animals" on public.transport_animal_docs for all to authenticated
  using (transport_animal_id in (select private.my_transport_animal_ids()))
  with check (transport_animal_id in (select private.my_transport_animal_ids()) and run_id in (select private.joined_run_ids()));

-- The public volunteer sign-up page: only what it shows, no names, phones or emails
create or replace function public.transport_signup_page(p_run uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'run', json_build_object('id', r.id, 'run_name', r.run_name, 'transport_date', r.transport_date, 'notes', r.notes, 'volunteer_needs', r.volunteer_needs),
    'animals', coalesce((select json_agg(json_build_object('id', a.id, 'pet_name', a.pet_name, 'pet_size', a.pet_size, 'source_pet_id', a.source_pet_id))
      from public.transport_animals a where a.run_id = r.id), '[]'::json),
    'legs', coalesce((select json_agg(json_build_object('id', l.id, 'leg_order', l.leg_order, 'pickup_name', l.pickup_name, 'pickup_address', l.pickup_address,
      'pickup_time', l.pickup_time, 'dropoff_name', l.dropoff_name, 'dropoff_address', l.dropoff_address, 'dropoff_time', l.dropoff_time) order by l.leg_order)
      from public.transport_legs l where l.run_id = r.id), '[]'::json),
    'signups', coalesce((select json_agg(json_build_object('need_type', s.need_type))
      from public.transport_volunteer_signups s where s.run_id = r.id), '[]'::json))
  from public.transport_runs r where r.id = p_run
$$;

-- ── Site content ────────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can insert about_page_content" on public.about_page_content;
drop policy if exists "Authenticated users can update about_page_content" on public.about_page_content;
create policy "Admins manage about page" on public.about_page_content for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "Admin write site_settings" on public.site_settings;
create policy "Admin write site_settings" on public.site_settings for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ── Resources: the rules existed but were never switched on ─────────────────
drop policy if exists resources_admin_all on public.resources;
drop policy if exists resources_insert on public.resources;
drop policy if exists resources_public_read on public.resources;
drop policy if exists resources_own_update on public.resources;
create policy resources_admin_all on public.resources for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy resources_public_read on public.resources for select
  using ((status = 'approved' and is_published) or lower(submitted_by_email) = (select private.jwt_email()));
create policy resources_insert on public.resources for insert to authenticated
  with check (lower(submitted_by_email) = (select private.jwt_email()));
create policy resources_own_update on public.resources for update to authenticated
  using (lower(submitted_by_email) = (select private.jwt_email())) with check (lower(submitted_by_email) = (select private.jwt_email()));
create policy resources_own_delete on public.resources for delete to authenticated
  using (lower(submitted_by_email) = (select private.jwt_email()));
alter table public.resources enable row level security;

create or replace function public.protect_resource_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not private.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'pending'; new.approved_by_email := null; new.approved_at := null;
    else
      new.status := old.status; new.approved_by_email := old.approved_by_email; new.approved_at := old.approved_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists resources_protect_approval on public.resources;
create trigger resources_protect_approval before insert or update on public.resources
  for each row execute function public.protect_resource_approval();

-- ── People may only create records as themselves ─────────────────────────────
drop policy if exists "Authenticated users can insert posts" on public.posts;
create policy "Authenticated users can insert posts" on public.posts for insert to authenticated
  with check (created_by = (select auth.uid()) and lower(author_email) = (select private.jwt_email()));

drop policy if exists "Authenticated users can report lost/found pets" on public.lost_found_pets;
create policy "Authenticated users can report lost/found pets" on public.lost_found_pets for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "Authenticated users can insert owned pets" on public.owned_pets;
drop policy if exists "Owned pets are readable by owner" on public.owned_pets;
drop policy if exists "Owners can update their pets" on public.owned_pets;
drop policy if exists "Owners can delete their pets" on public.owned_pets;
create policy "Owners manage their pets" on public.owned_pets for all to authenticated
  using (lower(owner_email) = (select private.jwt_email())) with check (lower(owner_email) = (select private.jwt_email()));

drop policy if exists "Allow cloaked email insert" on public.cloaked_emails;
drop policy if exists insert_own_cloaked_emails on public.cloaked_emails;
drop policy if exists select_own_cloaked_emails on public.cloaked_emails;
drop policy if exists update_own_cloaked_emails on public.cloaked_emails;
drop policy if exists delete_own_cloaked_emails on public.cloaked_emails;
create policy "Users manage their cloaked emails" on public.cloaked_emails for all to authenticated
  using (lower(user_email) = (select private.jwt_email())) with check (lower(user_email) = (select private.jwt_email()));

-- ── Files ───────────────────────────────────────────────────────────────────
-- Photo links keep working: the uploads bucket is public. These rules cover listing, replacing and deleting.
drop policy if exists "Authenticated users can delete uploads" on storage.objects;
drop policy if exists "Authenticated users can update uploads" on storage.objects;
drop policy if exists "Public read access for uploads" on storage.objects;
drop policy if exists "Public read uploads" on storage.objects;
create policy "Owners list uploads" on storage.objects for select to authenticated
  using (bucket_id = 'uploads' and (owner_id = (select auth.uid())::text or (select private.is_admin())));
create policy "Owners update uploads" on storage.objects for update to authenticated
  using (bucket_id = 'uploads' and (owner_id = (select auth.uid())::text or (select private.is_admin())))
  with check (bucket_id = 'uploads');
create policy "Owners delete uploads" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and (owner_id = (select auth.uid())::text or (select private.is_admin())));

drop policy if exists "Anyone can delete transport docs" on storage.objects;
drop policy if exists "Anyone can upload transport docs" on storage.objects;
drop policy if exists "Public read transport docs storage" on storage.objects;
create policy "Run members use transport docs" on storage.objects for all to authenticated
  using (bucket_id = 'transport-docs' and ((select private.is_admin())
    or (storage.foldername(name))[1] in (select x::text from private.my_run_ids() x)
    or (storage.foldername(name))[2] in (select x::text from private.my_transport_animal_ids() x)))
  with check (bucket_id = 'transport-docs' and ((select private.is_admin())
    or (storage.foldername(name))[1] in (select x::text from private.my_run_ids() x)
    or (storage.foldername(name))[2] in (select x::text from private.my_transport_animal_ids() x)));

-- Health papers are opened with short-lived links instead of permanent public ones
update storage.buckets set public = false where id = 'transport-docs';
-- Photos, videos and PDFs only, up to 50 MB
update storage.buckets set file_size_limit = 52428800, allowed_mime_types = array['image/jpeg','image/jpg','image/png','image/webp','image/gif',
  'image/heic','image/heif','image/avif','video/mp4','video/quicktime','video/webm','application/pdf'] where id = 'uploads';

-- ── Scheduled transport reminders carry a secret so nobody else can trigger them ─
create table if not exists private.job_secrets (name text primary key, secret text not null);
insert into private.job_secrets values ('transport_reminders', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict do nothing;
revoke all on private.job_secrets from public, anon, authenticated;
create or replace function public.check_job_secret(p_name text, p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.job_secrets s where s.name = p_name and s.secret = p_secret)
$$;
revoke execute on function public.check_job_secret(text, text) from public, anon, authenticated;
grant execute on function public.check_job_secret(text, text) to service_role;
select cron.schedule('send-transport-reminders-daily', '0 12 * * *', $job$
  select net.http_post(
    url := 'https://cusasvqlleosumnmnnjm.supabase.co/functions/v1/send-transport-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-job-secret', (select secret from private.job_secrets where name = 'transport_reminders')),
    body := '{}'::jsonb);
$job$);

-- ── Function hygiene ────────────────────────────────────────────────────────
revoke execute on function public.block_self_promotion(), public.handle_new_user(), public.protect_rescue_name(), public.protect_resource_approval() from public, anon, authenticated;
alter function public.set_updated_date() set search_path = '';
alter function public.parse_rescue_address() set search_path = public;

-- Same rule as before, without looking up profiles inside a profiles rule
drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile" on public.profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
