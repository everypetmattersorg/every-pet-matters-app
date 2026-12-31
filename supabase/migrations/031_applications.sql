-- Adoption and foster applications had no rules at all, so nobody could submit or read one.
-- They are submitted through /api/application-submitted (server key), so visitors never write here directly.

create or replace function private.my_rescue_emails() returns setof text
language sql stable security definer set search_path = '' as $$
  select lower(r.email) from public.rescues r
   where r.created_by = auth.uid() or lower(r.email) = private.jwt_email()
$$;
grant execute on function private.my_rescue_emails() to anon, authenticated, service_role;

create policy "Rescues read their adoption applications" on public.adoption_applications for select to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));
create policy "Rescues review their adoption applications" on public.adoption_applications for update to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()))
  with check ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));

create policy "Rescues read their foster applications" on public.foster_applications for select to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));
create policy "Rescues review their foster applications" on public.foster_applications for update to authenticated
  using ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()))
  with check ((select private.is_admin()) or lower(rescue_email) in (select private.my_rescue_emails()));

-- Applicants see their own applications without the shelter's private notes
create or replace function public.my_foster_applications() returns setof public.foster_applications
language sql stable security definer set search_path = '' as $$
  select (jsonb_populate_record(f, '{"rescue_notes": null}'::jsonb)).*
  from public.foster_applications f
  where f.created_by = auth.uid()
  order by f.created_date desc
$$;

-- Adds one message as the signed-in person; the conversation can't be rewritten
create or replace function public.send_foster_message(p_application uuid, p_content text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_messages jsonb; v_name text;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if coalesce(trim(p_content), '') = '' or length(p_content) > 5000 then raise exception 'Messages must be 1 to 5000 characters'; end if;
  select coalesce(nullif(p.full_name, ''), p.email) into v_name from public.profiles p where p.id = auth.uid();
  update public.foster_applications f
     set messages = coalesce(f.messages, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
       'sender_email', auth.jwt() ->> 'email', 'sender_name', v_name, 'content', trim(p_content), 'timestamp', now()))
   where f.id = p_application
     and (f.created_by = auth.uid() or private.is_admin() or lower(f.rescue_email) in (select private.my_rescue_emails()))
  returning f.messages into v_messages;
  if v_messages is null then raise exception 'Application not found'; end if;
  return v_messages;
end $$;
revoke execute on function public.my_foster_applications(), public.send_foster_message(uuid, text) from public, anon;
grant execute on function public.my_foster_applications(), public.send_foster_message(uuid, text) to authenticated;
