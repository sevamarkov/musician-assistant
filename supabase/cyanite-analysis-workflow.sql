-- Idempotent state for asynchronous Cyanite analysis jobs.

create table if not exists public.cyanite_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases(id) on delete cascade,
  task_id uuid not null references public.release_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cyanite_library_track_id text,
  audio_storage_path text not null,
  status text not null default 'uploading',
  error_message text,
  attempt_count integer not null default 1,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cyanite_analysis_jobs_status_check
    check (status in ('uploading', 'processing', 'completed', 'failed')),
  constraint cyanite_analysis_jobs_attempt_count_check check (attempt_count > 0),
  constraint cyanite_analysis_jobs_release_unique unique (release_id),
  constraint cyanite_analysis_jobs_task_unique unique (task_id),
  constraint cyanite_analysis_jobs_library_track_unique unique (cyanite_library_track_id)
);

alter table public.cyanite_analysis_jobs enable row level security;

drop policy if exists "Users can view their own Cyanite analysis jobs" on public.cyanite_analysis_jobs;
create policy "Users can view their own Cyanite analysis jobs"
on public.cyanite_analysis_jobs for select
using (auth.uid() = user_id);

create index if not exists cyanite_analysis_jobs_user_release_idx
on public.cyanite_analysis_jobs (user_id, release_id);

create index if not exists cyanite_analysis_jobs_status_updated_idx
on public.cyanite_analysis_jobs (status, updated_at);

-- Recover legacy Track Data tasks that were manually or falsely completed.
update public.release_tasks as task
set status = 'pending',
    completed_at = null,
    updated_at = now()
where task.task_code = 'retrieve_track_data'
  and task.status = 'completed'
  and not exists (
    select 1
    from public.track_analysis as analysis
    where analysis.release_id = task.release_id
      and analysis.raw_analysis is not null
      and analysis.cyanite_library_track_id is not null
  );
