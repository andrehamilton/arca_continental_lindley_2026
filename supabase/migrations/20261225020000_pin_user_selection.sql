create or replace view public.staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id from public.staff where active;

create or replace view public.my_staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id from public.staff
  where active and auth_user_id = (select auth.uid());

revoke all on public.my_staff_roster from anon, public;
grant select on public.my_staff_roster to authenticated;
revoke all on public.staff_roster from anon, public;
grant select on public.staff_roster to anon, authenticated;
