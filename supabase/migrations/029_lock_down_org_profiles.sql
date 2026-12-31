-- The "Admins can manage ..." policies were open to every signed-in user.
-- Limit writes to real admins and each organization's own profile. Public reading is unchanged.

drop policy if exists "Admins can manage rescues" on public.rescues;
create policy "Admins can manage rescues" on public.rescues
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

-- An owner is the person whose login email is on the profile, or who created it
-- (onboarding lets people enter an organization email that differs from their login).
drop policy if exists "Rescue owners can insert their own profile" on public.rescues;
create policy "Rescue owners can insert their own profile" on public.rescues
  for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "Rescue owners can update their own profile" on public.rescues;
create policy "Rescue owners can update their own profile" on public.rescues
  for update to authenticated
  using (created_by = (select auth.uid()) or lower(email) = lower((select auth.jwt()) ->> 'email'))
  with check (created_by = (select auth.uid()) or lower(email) = lower((select auth.jwt()) ->> 'email'));

drop policy if exists "Admins can manage shelter details" on public.shelter_details;
create policy "Admins can manage shelter details" on public.shelter_details
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

drop policy if exists "Owners can insert their own shelter details" on public.shelter_details;
create policy "Owners can insert their own shelter details" on public.shelter_details
  for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "Owners can update their own shelter details" on public.shelter_details;
create policy "Owners can update their own shelter details" on public.shelter_details
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));
