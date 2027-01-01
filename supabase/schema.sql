-- Apply in the Supabase SQL Editor. New accounts created through the admin
-- invitation function receive the user role by default.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'); $$;

alter table public.profiles enable row level security;
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id or (select public.is_platform_admin()));
drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles" on public.profiles
  for update to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create or replace function public.create_user_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'user');
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure public.create_user_profile();

-- Backfill Auth accounts that existed before this schema was applied.
insert into public.profiles (id, full_name, role)
select id, coalesce(raw_user_meta_data ->> 'full_name', ''), 'user'
from auth.users
on conflict (id) do nothing;

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 5000),
  progress smallint not null default 0 check (progress between 0 and 100),
  author_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "Authenticated users can read announcements" on public.announcements;
create policy "Authenticated users can read announcements" on public.announcements
  for select to authenticated using (true);
drop policy if exists "Admins can manage announcements" on public.announcements;
create policy "Admins can manage announcements" on public.announcements
  for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create table if not exists public.platform_services (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 120),
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.platform_services enable row level security;
drop policy if exists "Authenticated users can read services" on public.platform_services;
create policy "Authenticated users can read services" on public.platform_services
  for select to authenticated using (true);
drop policy if exists "Admins can manage services" on public.platform_services;
create policy "Admins can manage services" on public.platform_services
  for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- Employee roster is separate from login accounts. Employees do not need a
-- Supabase Auth account to appear in a shift roster.
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 160),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists companies_name_case_insensitive
  on public.companies (lower(name));
alter table public.companies enable row level security;
drop policy if exists "Admins can manage companies" on public.companies;
create policy "Admins can manage companies" on public.companies
  for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));
grant select, insert, update, delete on public.companies to authenticated;

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(full_name) between 2 and 160),
  first_name text not null check (length(first_name) between 1 and 80),
  last_name text check (last_name is null or length(last_name) between 1 and 120),
  dni text unique check (dni is null or dni ~ '^[0-9]{8}$'),
  birth_date date,
  company text not null check (length(company) between 1 and 160),
  company_id uuid references public.companies(id) on delete restrict,
  email text not null,
  contact_email text,
  login_id text not null,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  shift smallint not null check (shift between 1 and 3),
  active boolean not null default true,
  location_required boolean not null default true,
  created_at timestamptz not null default now()
);
-- Add the personal-data fields when upgrading a database with an older staff table.
alter table public.staff add column if not exists first_name text;
alter table public.staff add column if not exists last_name text;
alter table public.staff add column if not exists dni text;
alter table public.staff add column if not exists birth_date date;
alter table public.staff add column if not exists company text;
alter table public.staff add column if not exists company_id uuid references public.companies(id) on delete restrict;
alter table public.staff add column if not exists email text;
alter table public.staff add column if not exists contact_email text;
alter table public.staff add column if not exists login_id text;
alter table public.staff add column if not exists auth_user_id uuid references auth.users(id) on delete set null;
alter table public.staff add column if not exists location_required boolean not null default true;
alter table public.staff alter column last_name drop not null;
alter table public.staff alter column dni drop not null;
alter table public.staff alter column birth_date drop not null;
update public.staff set contact_email = email
  where contact_email is null and email is not null and email not like '%@acceso.arca-continental.invalid';
create unique index if not exists staff_dni_unique on public.staff (dni) where dni is not null;
create unique index if not exists staff_login_id_unique on public.staff (login_id) where login_id is not null;
create unique index if not exists staff_email_unique on public.staff (lower(email)) where email is not null;
create unique index if not exists staff_contact_email_unique on public.staff (lower(contact_email)) where contact_email is not null;
create unique index if not exists staff_auth_user_unique on public.staff (auth_user_id) where auth_user_id is not null;
alter table public.staff enable row level security;
drop policy if exists "Authenticated users can read active staff" on public.staff;
drop policy if exists "Admins can read staff" on public.staff;
create policy "Admins can read staff" on public.staff for select to authenticated
  using ((select public.is_platform_admin()));
drop policy if exists "Admins can manage staff" on public.staff;
create policy "Admins can manage staff" on public.staff
  for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create table if not exists public.staff_shift_history (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  previous_shift smallint not null check (previous_shift between 1 and 3),
  new_shift smallint not null check (new_shift between 1 and 3),
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text not null default 'Administrador',
  changed_at timestamptz not null default now()
);
alter table public.staff_shift_history enable row level security;
drop policy if exists "Admins can read staff shift history" on public.staff_shift_history;
create policy "Admins can read staff shift history" on public.staff_shift_history
  for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.staff_shift_history from anon, public;
grant select on public.staff_shift_history to authenticated;

create or replace function public.record_staff_shift_change()
returns trigger language plpgsql security definer set search_path = ''
as $$ declare actor_name text; begin
  if old.shift is distinct from new.shift then
    select full_name into actor_name from public.profiles where id = (select auth.uid());
    insert into public.staff_shift_history (staff_id, previous_shift, new_shift, changed_by, changed_by_name)
    values (new.id, old.shift, new.shift, (select auth.uid()), coalesce(nullif(actor_name, ''), 'Administrador'));
  end if;
  return new;
end; $$;
drop trigger if exists staff_shift_change_history on public.staff;
create trigger staff_shift_change_history after update of shift on public.staff
  for each row execute procedure public.record_staff_shift_change();

-- Keep personal identifiers and birth dates out of the roster available to users.
create or replace view public.staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id, location_required from public.staff where active;
create or replace view public.my_staff_roster with (security_barrier = true) as
  select id, full_name, shift, login_id, location_required from public.staff
  where active and auth_user_id = (select auth.uid());
revoke all on public.my_staff_roster from anon, public;
grant select on public.my_staff_roster to authenticated;
create or replace view public.my_staff_profile with (security_barrier = true) as
  select first_name, last_name, dni, birth_date, contact_email
  from public.staff where active and auth_user_id = (select auth.uid());
revoke all on public.my_staff_profile from anon, public;
grant select on public.my_staff_profile to authenticated;
create or replace function public.update_my_staff_profile(
  p_first_name text, p_last_name text, p_dni text, p_birth_date date, p_contact_email text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  own_id uuid;
  clean_first text := btrim(coalesce(p_first_name, ''));
  clean_last text := nullif(btrim(coalesce(p_last_name, '')), '');
  clean_dni text := nullif(btrim(coalesce(p_dni, '')), '');
  clean_email text := nullif(lower(btrim(coalesce(p_contact_email, ''))), '');
  clean_name text;
begin
  select id into own_id from public.staff
    where auth_user_id = (select auth.uid()) and active for update;
  if own_id is null then raise exception 'No se encontró una ficha activa vinculada a tu usuario.'; end if;
  if length(clean_first) not between 1 and 80 or length(coalesce(clean_last, '')) > 120 then
    raise exception 'Revisa los nombres ingresados.';
  end if;
  if clean_dni is not null and clean_dni !~ '^[0-9]{8}$' then raise exception 'El DNI debe tener 8 dígitos.'; end if;
  if p_birth_date is not null and p_birth_date > current_date then raise exception 'La fecha de nacimiento no puede ser futura.'; end if;
  if clean_email is not null and clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Ingresa un correo válido.';
  end if;
  clean_name := concat_ws(' ', clean_first, clean_last);
  update public.staff set first_name = clean_first, last_name = clean_last, full_name = clean_name,
    dni = clean_dni, birth_date = p_birth_date, contact_email = clean_email where id = own_id;
  update public.profiles set full_name = clean_name where id = (select auth.uid());
end; $$;
revoke all on function public.update_my_staff_profile(text, text, text, date, text) from public, anon;
grant execute on function public.update_my_staff_profile(text, text, text, date, text) to authenticated;
drop view if exists public.staff_admin_directory;
create or replace view public.staff_admin_directory with (security_barrier = true) as
  select s.id, s.full_name, s.first_name, s.last_name, s.dni, s.birth_date,
    coalesce(c.name, s.company) as company, s.company_id, s.shift, s.contact_email as email, s.login_id, s.active, s.location_required
  from public.staff s left join public.companies c on c.id = s.company_id
  where public.is_platform_admin();
revoke all on public.staff from anon, authenticated;
grant insert, update, delete on public.staff to authenticated;
revoke all on public.staff_roster from anon, public;
grant select on public.staff_roster to anon, authenticated;
revoke all on public.staff_admin_directory from anon, public;
grant select on public.staff_admin_directory to authenticated;

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id),
  attendance_date date not null default current_date,
  line_number smallint,
  confirmed boolean not null default false,
  confirmed_at timestamptz,
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (staff_id, attendance_date)
);
alter table public.attendance add column if not exists line_number smallint;
alter table public.attendance add column if not exists latitude double precision;
alter table public.attendance add column if not exists longitude double precision;
alter table public.attendance add column if not exists location_accuracy double precision;
alter table public.attendance add column if not exists confirmed boolean not null default false;
alter table public.attendance add column if not exists confirmed_at timestamptz;
alter table public.attendance drop constraint if exists attendance_line_number_check;
alter table public.attendance add constraint attendance_line_number_check
  check (line_number is null or line_number between 1 and 12);
create or replace function public.require_attendance_line()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.line_number is null then raise exception 'Selecciona una línea del 1 al 12.'; end if;
  return new;
end; $$;
drop trigger if exists attendance_require_line on public.attendance;
create trigger attendance_require_line before insert on public.attendance
  for each row execute procedure public.require_attendance_line();
alter table public.attendance enable row level security;

create or replace function public.owns_active_staff_member(target_staff_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (
  select 1 from public.staff
  where id = target_staff_id and auth_user_id = (select auth.uid()) and active
); $$;
revoke all on function public.owns_active_staff_member(uuid) from public, anon;
grant execute on function public.owns_active_staff_member(uuid) to authenticated;

drop policy if exists "Authenticated users can read attendance" on public.attendance;
drop policy if exists "Users can read own attendance" on public.attendance;
create policy "Users can read own attendance" on public.attendance
  for select to authenticated using (
    (select public.is_platform_admin()) or (select public.owns_active_staff_member(staff_id))
  );
drop policy if exists "Users can register attendance" on public.attendance;
create policy "Users can register attendance" on public.attendance
  for insert to authenticated with check (
    (select auth.uid()) = recorded_by
    and ((select public.is_platform_admin()) or (select public.owns_active_staff_member(staff_id)))
  );
drop policy if exists "Admins can manage attendance" on public.attendance;
create policy "Admins can manage attendance" on public.attendance
  for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- Turn off Supabase Auth > Settings > User Signups > Allow new users to sign up.
-- Create the first admin account in the dashboard, then promote its profile:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'admin@empresa.com');
