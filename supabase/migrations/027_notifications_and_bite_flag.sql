-- The bell never worked: no policy let anyone read their notifications, and most types were refused.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'application', 'appointment', 'vaccination', 'medication', 'event', 'system',
  'adoption_application', 'foster_application', 'adoption_finalized',
  'volunteer_invite', 'volunteer_approved', 'volunteer_declined', 'volunteer_opportunity',
  'pet_alert', 'resource_approved'
));

-- People manage only their own, and can only change whether it is read. Creating goes through /api/notify.
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications for select to authenticated
  using (lower(user_email) = lower(auth.jwt() ->> 'email'));
drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications" on public.notifications for update to authenticated
  using (lower(user_email) = lower(auth.jwt() ->> 'email'))
  with check (lower(user_email) = lower(auth.jwt() ->> 'email'));
drop policy if exists "Users delete own notifications" on public.notifications;
create policy "Users delete own notifications" on public.notifications for delete to authenticated
  using (lower(user_email) = lower(auth.jwt() ->> 'email'));

-- True when the shelter's bite record or staff notes describe a bite to a person or animal
alter table public.adoptable_pets add column if not exists bite_flag boolean;
