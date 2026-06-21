create table if not exists public.releases (
  id uuid primary key default gen_random_uuid()
);

alter table public.releases
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists artist_id uuid references public.artists(id) on delete set null,
  add column if not exists title text,
  add column if not exists slug text,
  add column if not exists status text default 'draft',
  add column if not exists release_date date,
  add column if not exists audio_storage_path text,
  add column if not exists audio_original_filename text,
  add column if not exists audio_file_size bigint,
  add column if not exists duration_seconds integer,
  add column if not exists bpm integer,
  add column if not exists musical_key text,
  add column if not exists energy integer,
  add column if not exists danceability integer,
  add column if not exists mood text,
  add column if not exists genre_guess text,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

update public.releases
set
  title = coalesce(title, 'Untitled Release'),
  slug = coalesce(slug, 'untitled-release-' || id::text),
  status = coalesce(status, 'draft'),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now())
where title is null
  or slug is null
  or status is null
  or created_at is null
  or updated_at is null;

alter table public.releases
  alter column user_id set not null,
  alter column title set not null,
  alter column slug set not null,
  alter column status set not null,
  alter column status set default 'draft',
  alter column created_at set not null,
  alter column created_at set default now(),
  alter column updated_at set not null,
  alter column updated_at set default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'releases_user_slug_unique'
      and conrelid = 'public.releases'::regclass
  ) then
    alter table public.releases
      add constraint releases_user_slug_unique unique (user_id, slug);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'releases_status_check'
      and conrelid = 'public.releases'::regclass
  ) then
    alter table public.releases
      add constraint releases_status_check check (status in ('draft', 'planning', 'ready', 'released'));
  end if;
end $$;

alter table public.releases enable row level security;

drop policy if exists "Users can view their own releases" on public.releases;
create policy "Users can view their own releases"
on public.releases for select
using (auth.uid() = user_id);

drop policy if exists "Users can create their own releases" on public.releases;
create policy "Users can create their own releases"
on public.releases for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own releases" on public.releases;
create policy "Users can update their own releases"
on public.releases for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own releases" on public.releases;
create policy "Users can delete their own releases"
on public.releases for delete
using (auth.uid() = user_id);

create index if not exists releases_user_id_created_at_idx
on public.releases (user_id, created_at desc);

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('release-audio', 'release-audio', false, array['audio/mpeg'])
on conflict (id) do update
set public = false,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload their own release audio" on storage.objects;
create policy "Users can upload their own release audio"
on storage.objects for insert
with check (
  bucket_id = 'release-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can view their own release audio" on storage.objects;
create policy "Users can view their own release audio"
on storage.objects for select
using (
  bucket_id = 'release-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can update their own release audio" on storage.objects;
create policy "Users can update their own release audio"
on storage.objects for update
using (
  bucket_id = 'release-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'release-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can delete their own release audio" on storage.objects;
create policy "Users can delete their own release audio"
on storage.objects for delete
using (
  bucket_id = 'release-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);
