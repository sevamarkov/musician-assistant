-- Idempotent normalization state and restricted raw Cyanite payload storage.

create extension if not exists pgcrypto with schema extensions;

alter table public.track_analysis
  add column if not exists normalization_version integer,
  add column if not exists normalization_source text,
  add column if not exists semantic_highlights jsonb,
  add column if not exists playlist_matching_status text not null default 'not_requested',
  add column if not exists playlist_matching_attempt_count integer not null default 0,
  add column if not exists playlist_matching_requested_at timestamptz,
  add column if not exists playlist_matching_completed_at timestamptz,
  add column if not exists playlist_matching_next_retry_at timestamptz,
  add column if not exists playlist_matching_error_code text,
  add column if not exists playlist_matching_error_message text;

alter table public.track_analysis
  drop constraint if exists track_analysis_playlist_matching_status_check;

alter table public.track_analysis
  add constraint track_analysis_playlist_matching_status_check
  check (playlist_matching_status in (
    'not_requested',
    'processing',
    'completed',
    'no_matches',
    'unavailable',
    'retryable_failure'
  ));

alter table public.track_analysis
  drop constraint if exists track_analysis_playlist_matching_attempt_count_check;

alter table public.track_analysis
  add constraint track_analysis_playlist_matching_attempt_count_check
  check (playlist_matching_attempt_count between 0 and 3);

-- Backfill historical Playlist Matching results without making any provider calls.
update public.track_analysis
set
  playlist_matching_status = case
    when lower(coalesce(playlist_matches->>'errorCode', '')) in ('noteligible', 'invalidargument')
      then 'unavailable'
    when lower(coalesce(
      playlist_matches->>'errorCode',
      playlist_matches#>>'{data,playlistMatching,code}',
      ''
    )) = 'matchingfailed'
      then 'retryable_failure'
    when coalesce(jsonb_array_length(
      case when jsonb_typeof(playlist_matches->'playlists') = 'array'
        then playlist_matches->'playlists' else '[]'::jsonb end
    ), 0) > 0
      then 'completed'
    when coalesce(jsonb_array_length(
      case when jsonb_typeof(playlist_matches#>'{data,playlistMatching,edges}') = 'array'
        then playlist_matches#>'{data,playlistMatching,edges}' else '[]'::jsonb end
    ), 0) > 0
      then 'completed'
    when playlist_matches->>'resultType' = 'PlaylistMatchingConnection'
      or playlist_matches#>>'{data,playlistMatching,__typename}' = 'PlaylistMatchingConnection'
      then 'no_matches'
    when playlist_matches is not null
      then 'completed'
    else 'not_requested'
  end,
  playlist_matching_completed_at = case
    when playlist_matches is not null then coalesce(updated_at, now())
    else null
  end
where playlist_matching_status = 'not_requested';

update public.track_analysis
set
  playlist_matching_completed_at = null,
  playlist_matching_next_retry_at = coalesce(playlist_matching_next_retry_at, now())
where playlist_matching_status = 'retryable_failure';

create index if not exists track_analysis_playlist_matching_recovery_idx
on public.track_analysis (playlist_matching_status, playlist_matching_next_retry_at)
where playlist_matching_status in ('not_requested', 'retryable_failure');

create table if not exists public.cyanite_analysis_payloads (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.cyanite_analysis_jobs(id) on delete cascade,
  release_id uuid not null references public.releases(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cyanite_library_track_id text,
  payload_hash text not null,
  raw_payload jsonb not null,
  processing_status text not null default 'received',
  processing_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cyanite_analysis_payloads_release_unique unique (release_id),
  constraint cyanite_analysis_payloads_status_check
    check (processing_status in ('received', 'normalizing', 'normalized', 'failed'))
);

alter table public.cyanite_analysis_payloads enable row level security;
revoke all on public.cyanite_analysis_payloads from anon, authenticated;

create unique index if not exists cyanite_analysis_payloads_job_unique
on public.cyanite_analysis_payloads (job_id)
where job_id is not null;

create unique index if not exists cyanite_analysis_payloads_library_track_unique
on public.cyanite_analysis_payloads (cyanite_library_track_id)
where cyanite_library_track_id is not null;

-- Preserve legacy raw payloads in the restricted table before removing them
-- from the normal user-facing analysis record.
insert into public.cyanite_analysis_payloads (
  job_id,
  release_id,
  user_id,
  cyanite_library_track_id,
  payload_hash,
  raw_payload,
  processing_status
)
select
  job.id,
  analysis.release_id,
  release.user_id,
  analysis.cyanite_library_track_id,
  encode(extensions.digest(convert_to(analysis.raw_analysis::text, 'UTF8'), 'sha256'), 'hex'),
  analysis.raw_analysis,
  'normalized'
from public.track_analysis as analysis
join public.releases as release on release.id = analysis.release_id
left join public.cyanite_analysis_jobs as job on job.release_id = analysis.release_id
where analysis.raw_analysis is not null
on conflict (release_id) do nothing;

update public.track_analysis
set raw_analysis = null
where raw_analysis is not null;

alter table public.cyanite_analysis_jobs
  add column if not exists result_hash text,
  add column if not exists normalization_version integer,
  add column if not exists normalization_source text;

alter table public.cyanite_analysis_jobs
  drop constraint if exists cyanite_analysis_jobs_status_check;

alter table public.cyanite_analysis_jobs
  add constraint cyanite_analysis_jobs_status_check
  check (status in (
    'uploading',
    'processing',
    'cyanite_received',
    'normalizing',
    'normalized',
    'completed',
    'failed'
  ));

create index if not exists cyanite_analysis_jobs_result_hash_idx
on public.cyanite_analysis_jobs (result_hash)
where result_hash is not null;
