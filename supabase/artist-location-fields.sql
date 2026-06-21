alter table public.artists
  add column if not exists hometown_city text,
  add column if not exists hometown_country text,
  add column if not exists currently_based_city text,
  add column if not exists currently_based_country text;
