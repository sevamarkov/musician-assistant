-- Idempotent Storage configuration for every ReleaseBud file workflow.
-- Apply after onboarding-profile-storage.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('artist-logos', 'artist-logos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('artist-banners', 'artist-banners', true, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
  ('release-audio', 'release-audio', false, 104857600, array['audio/mpeg']),
  ('release-artwork', 'release-artwork', false, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
  ('release-canvas', 'release-canvas', false, 104857600, array['image/webp', 'video/mp4']),
  ('release-content-mockups', 'release-content-mockups', true, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users manage their own artist logos" on storage.objects;
create policy "Users manage their own artist logos"
on storage.objects for all
using (
  bucket_id = 'artist-logos'
  and exists (
    select 1 from public.artists
    where artists.id::text = (storage.foldername(name))[1]
      and artists.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'artist-logos'
  and exists (
    select 1 from public.artists
    where artists.id::text = (storage.foldername(name))[1]
      and artists.user_id = auth.uid()
  )
);

drop policy if exists "Users manage their own artist banners" on storage.objects;
create policy "Users manage their own artist banners"
on storage.objects for all
using (bucket_id = 'artist-banners' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'artist-banners' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users manage their own release audio" on storage.objects;
create policy "Users manage their own release audio"
on storage.objects for all
using (bucket_id = 'release-audio' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'release-audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users manage their own release artwork" on storage.objects;
create policy "Users manage their own release artwork"
on storage.objects for all
using (bucket_id = 'release-artwork' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'release-artwork' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users manage their own release canvas" on storage.objects;
create policy "Users manage their own release canvas"
on storage.objects for all
using (bucket_id = 'release-canvas' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'release-canvas' and (storage.foldername(name))[1] = auth.uid()::text);

-- Generated social mockups are written and downloaded by authenticated server
-- routes using the service role. The public setting preserves existing URLs.
