-- Ensure platform administrators can update staff records through the
-- authenticated client. Keep the check centralized in the security-definer
-- helper so the RLS policy does not depend on client-side claims.
grant select, insert, update, delete on public.staff to authenticated;

drop policy if exists "Admins can read staff" on public.staff;
create policy "Admins can read staff" on public.staff
  for select to authenticated
  using ((select public.is_platform_admin()));

drop policy if exists "Admins can manage staff" on public.staff;
create policy "Admins can manage staff" on public.staff
  for all to authenticated
  using ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));
