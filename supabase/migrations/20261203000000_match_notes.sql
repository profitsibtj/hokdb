alter table public.matches
  add column if not exists match_notes text check (char_length(match_notes) <= 1000);

alter table public.schedules
  add column if not exists match_notes text check (char_length(match_notes) <= 1000);
