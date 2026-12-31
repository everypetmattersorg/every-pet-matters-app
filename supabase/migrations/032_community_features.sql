-- Volunteers, community, events, reviews, services, alerts, lost & found and "list a pet" had no rules
-- (nothing could be saved) or rejected what their forms send. Email addresses are never publicly readable.


-- ── Volunteers (applications are written by /api/volunteer) ─────────────────
alter table public.volunteer_applications alter column opportunity_id drop not null, alter column opportunity_title drop not null;
alter table public.volunteer_applications drop constraint if exists volunteer_applications_status_check;
alter table public.volunteer_applications add constraint volunteer_applications_status_check
  check (status in ('invited','pending','approved','declined','rejected','withdrawn','completed'));
create policy "Rescues and volunteers read applications" on public.volunteer_applications for select to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()) or lower(volunteer_email) = (select private.jwt_email()));
create policy "Rescues review applications" on public.volunteer_applications for update to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()))
  with check ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));

create policy "Anyone reads opportunities" on public.volunteer_opportunities for select using (true);
create policy "Rescues manage their opportunities" on public.volunteer_opportunities for all to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()))
  with check ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));

-- ── Community ───────────────────────────────────────────────────────────────
-- People are identified by their account id; no emails in public content
alter table public.posts alter column author_email drop not null;
update public.posts set author_email = null where author_email is not null;
drop policy if exists "Authenticated users can insert posts" on public.posts;
create policy "Authenticated users can insert posts" on public.posts for insert to authenticated
  with check (created_by = (select auth.uid()) and author_email is null and coalesce(jsonb_array_length(likes), 0) = 0 and coalesce(jsonb_array_length(rsvp_emails), 0) = 0);
create policy "Admins moderate posts" on public.posts for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

alter table public.comments alter column author_email drop not null;
create policy "Anyone reads comments" on public.comments for select using (true);
create policy "Members comment as themselves" on public.comments for insert to authenticated
  with check (created_by = (select auth.uid()) and author_email is null and coalesce(jsonb_array_length(mentioned_emails), 0) = 0 and length(content) between 1 and 5000);
create policy "Authors and admins delete comments" on public.comments for delete to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin()));

-- Likes and RSVPs hold account ids. Everyone may add or remove only their own.
create or replace function public.toggle_post_reaction(p_post uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me text := auth.uid()::text;
begin
  if v_me is null then raise exception 'Please sign in'; end if;
  if p_kind = 'like' then
    update public.posts set likes = case when coalesce(likes, '[]') ? v_me then likes - v_me else coalesce(likes, '[]') || to_jsonb(v_me) end where id = p_post;
  elsif p_kind = 'rsvp' then
    update public.posts set rsvp_emails = case when coalesce(rsvp_emails, '[]') ? v_me then rsvp_emails - v_me else coalesce(rsvp_emails, '[]') || to_jsonb(v_me) end where id = p_post;
  else raise exception 'Unknown reaction'; end if;
end $$;

create policy "People tag as themselves" on public.organization_tags for insert to authenticated
  with check (lower(tagged_by_email) = (select private.jwt_email()) and status = 'pending');
create policy "Tagged organizations and taggers read tags" on public.organization_tags for select to authenticated
  using ((select private.is_admin()) or lower(organization_email) = (select private.jwt_email()) or lower(tagged_by_email) = (select private.jwt_email()));
create or replace function public.respond_to_tag(p_tag uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.organization_tags;
begin
  update public.organization_tags set status = case when p_approve then 'approved' else 'rejected' end,
      approved_at = case when p_approve then now() end, approved_by_email = case when p_approve then auth.jwt() ->> 'email' end
   where id = p_tag and status = 'pending' and lower(organization_email) = private.jwt_email()
  returning * into t;
  if t.id is null then raise exception 'Tag not found'; end if;
  if p_approve and t.content_type = 'post' then
    update public.posts set tagged_organizations = coalesce(tagged_organizations, '[]') || to_jsonb(t.id::text) where id::text = t.post_id;
  elsif p_approve then
    update public.rescue_events set tagged_organizations = coalesce(tagged_organizations, '[]') || to_jsonb(t.id::text) where id::text = t.post_id;
  end if;
end $$;
revoke execute on function public.toggle_post_reaction(uuid, text), public.respond_to_tag(uuid, boolean) from public, anon;
grant execute on function public.toggle_post_reaction(uuid, text), public.respond_to_tag(uuid, boolean) to authenticated;

-- ── Events ──────────────────────────────────────────────────────────────────
alter table public.rescue_events add column if not exists promotional_description text;
create policy "Anyone reads events" on public.rescue_events for select using (true);
create policy "Rescues manage their events" on public.rescue_events for all to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()))
  with check ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));

create or replace function private.my_event_ids() returns setof text
language sql stable security definer set search_path = '' as $$
  select e.id::text from public.rescue_events e where lower(e.rescue_email) in (select private.my_rescue_emails())
$$;
grant execute on function private.my_event_ids() to anon, authenticated, service_role;
create unique index if not exists event_rsvps_one_each on public.event_rsvps (event_id, user_email);
create policy "People manage their RSVPs" on public.event_rsvps for all to authenticated
  using (user_email = (select auth.jwt() ->> 'email')) with check (user_email = (select auth.jwt() ->> 'email') and guests between 1 and 10);
create policy "Hosts read RSVPs" on public.event_rsvps for select to authenticated
  using ((select private.is_admin()) or event_id in (select private.my_event_ids()));

alter table public.event_reminders add column if not exists sent_at timestamptz;
create unique index if not exists event_reminders_one_each on public.event_reminders (event_id, user_email);
create policy "People manage their reminders" on public.event_reminders for all to authenticated
  using (user_email = (select auth.jwt() ->> 'email')) with check (user_email = (select auth.jwt() ->> 'email') and sent_at is null);

-- ── Reviews and services ────────────────────────────────────────────────────
alter table public.rescue_reviews alter column reviewer_email drop not null;
alter table public.service_reviews alter column reviewer_email drop not null;
create unique index if not exists rescue_reviews_one_each on public.rescue_reviews (rescue_email, created_by);
create unique index if not exists service_reviews_one_each on public.service_reviews (service_id, created_by);
create policy "Anyone reads reviews" on public.rescue_reviews for select using (true);
create policy "Members review rescues other than their own" on public.rescue_reviews for insert to authenticated
  with check (created_by = (select auth.uid()) and reviewer_email is null and lower(rescue_email) not in (select private.my_rescue_emails()));
create policy "Authors and admins delete reviews" on public.rescue_reviews for delete to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin()));
create policy "Anyone reads service reviews" on public.service_reviews for select using (true);
create policy "Members review services" on public.service_reviews for insert to authenticated
  with check (created_by = (select auth.uid()) and reviewer_email is null);
create policy "Authors and admins delete service reviews" on public.service_reviews for delete to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin()));

create policy "Anyone reads services" on public.services for select using (true);
create policy "Members add services" on public.services for insert to authenticated
  with check (created_by = (select auth.uid()) and added_by_email is null);
create policy "Owners and admins edit services" on public.services for update to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin())) with check (added_by_email is null);
create policy "Owners and admins delete services" on public.services for delete to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin()));

-- ── Personal records: only the person themselves ────────────────────────────
alter table public.alerts drop constraint if exists alerts_status_filter_check;
alter table public.alerts add constraint alerts_status_filter_check check (status_filter in ('both','lost','found','found_no_issues','found_injured','trapping_help'));
create policy "People manage their alerts" on public.alerts for all to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()) and lower(email) = (select private.jwt_email()));
create policy "People manage their photo searches" on public.photo_match_searches for all to authenticated
  using (lower(user_email) = (select private.jwt_email())) with check (lower(user_email) = (select private.jwt_email()));
alter table public.notification_preferences add column if not exists notifications_enabled boolean default true;
create policy "People manage their notification settings" on public.notification_preferences for all to authenticated
  using (lower(user_email) = (select private.jwt_email())) with check (lower(user_email) = (select private.jwt_email()));
create policy "People manage their pet preferences" on public.preferences for all to authenticated
  using (lower(user_email) = (select private.jwt_email())) with check (lower(user_email) = (select private.jwt_email()));
create policy "People send invites" on public.invites for insert to authenticated
  with check (lower(inviter_email) = (select private.jwt_email()) and signup_status = 'pending');
create policy "People read invites they sent" on public.invites for select to authenticated
  using (lower(inviter_email) = (select private.jwt_email()) or (select private.is_admin()));
create policy "Admins read sync logs" on public.sync_logs for select to authenticated using ((select private.is_admin()));

-- ── Lost & found ────────────────────────────────────────────────────────────
alter table public.lost_found_pets drop constraint if exists lost_found_pets_status_check;
alter table public.lost_found_pets add constraint lost_found_pets_status_check check (status in ('lost','found','reunited'));
alter table public.lost_found_pets add column if not exists has_collar boolean, add column if not exists is_microchipped boolean,
  add column if not exists alerts_sent_at timestamptz;
drop policy if exists "Anyone can read lost and found pets" on public.lost_found_pets;
create policy "Reporters and admins read full reports" on public.lost_found_pets for select to authenticated
  using (created_by = (select auth.uid()) or (select private.is_admin()));
create policy "Admins manage reports" on public.lost_found_pets for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
-- Everyone else sees the pet, never who reported it or how to reach them
create or replace function public.lost_found_listings(p_id uuid default null) returns setof public.lost_found_pets
language sql stable security definer set search_path = '' as $$
  select (jsonb_populate_record(l, '{"reporter_name": null, "reporter_email": null, "reporter_phone": null}'::jsonb)).*
  from public.lost_found_pets l where p_id is null or l.id = p_id
  order by l.created_date desc limit 500
$$;

-- ── "List a pet" ────────────────────────────────────────────────────────────
create policy "Admins manage adoptable pets" on public.adoptable_pets for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Rescues add their adoptable pets" on public.adoptable_pets for insert to authenticated
  with check (source is null and lower(rescue_email) in (select private.my_rescue_emails()) and lower(trim(rescue_name)) in (select private.my_org_names()));
create policy "Rescues edit their adoptable pets" on public.adoptable_pets for update to authenticated
  using (source is null and lower(rescue_email) in (select private.my_rescue_emails()))
  with check (source is null and lower(rescue_email) in (select private.my_rescue_emails()) and lower(trim(rescue_name)) in (select private.my_org_names()));
create policy "Rescues remove their adoptable pets" on public.adoptable_pets for delete to authenticated
  using (source is null and lower(rescue_email) in (select private.my_rescue_emails()));
