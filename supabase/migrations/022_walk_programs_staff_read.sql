-- Let a signed-in user read the walk programs they are staff on (or all, for
-- EPM admins), so the header menu can show a "Dog walk admin" link.
-- Volunteers, dogs and bookings stay API-only.
drop policy if exists walk_programs_staff_read on walk_programs;
create policy walk_programs_staff_read on walk_programs
  for select to authenticated
  using (
    exists (select 1 from unnest(admin_emails) e where lower(e) = lower(auth.jwt() ->> 'email'))
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );
