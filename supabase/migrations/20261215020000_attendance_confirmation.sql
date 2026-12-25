alter table public.attendance add column if not exists confirmed boolean not null default false;
alter table public.attendance add column if not exists confirmed_at timestamptz;
