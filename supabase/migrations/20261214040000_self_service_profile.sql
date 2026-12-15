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
