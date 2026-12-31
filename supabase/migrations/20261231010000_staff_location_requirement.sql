alter table public.staff
  add column if not exists location_required boolean not null default true;

create or replace view public.staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id, location_required
  from public.staff where active;

create or replace view public.my_staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id, location_required
  from public.staff
  where active and auth_user_id = (select auth.uid());

create or replace view public.staff_admin_directory with (security_barrier = true) as
  select s.id, s.full_name, s.first_name, s.last_name, s.dni, s.birth_date,
    coalesce(c.name, s.company) as company, s.company_id, s.shift,
    s.contact_email as email, s.login_id, s.active, s.location_required
  from public.staff s left join public.companies c on c.id = s.company_id
  where public.is_platform_admin();
