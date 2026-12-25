alter table public.attendance add column if not exists latitude double precision;
alter table public.attendance add column if not exists longitude double precision;
alter table public.attendance add column if not exists location_accuracy double precision;

alter table public.attendance drop constraint if exists attendance_location_coordinates_check;
alter table public.attendance add constraint attendance_location_coordinates_check
  check (
    (latitude is null and longitude is null and location_accuracy is null)
    or (latitude between -90 and 90 and longitude between -180 and 180 and location_accuracy >= 0)
  );
