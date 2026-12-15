alter table public.attendance add column if not exists line_number smallint;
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
