alter table public.schedules
  add column if not exists is_playoff boolean;
