create table if not exists public.release_tasks (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  task_type text not null default 'manual',
  status text not null default 'pending',
  due_date date not null,
  completed_at timestamptz,
  sort_order integer not null default 0,
  task_code text,
  milestone_number integer,
  milestone_name text,
  priority text,
  depends_on_task_code text,
  content_pool_type text,
  icon_name text,
  user_input text,
  ai_output text,
  generation_attempt_log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint release_tasks_generation_attempt_log_array check (jsonb_typeof(generation_attempt_log) = 'array'),
  constraint release_tasks_task_type_check check (task_type in ('automatic', 'manual', 'triggered')),
  constraint release_tasks_status_check check (status in ('pending', 'completed'))
);

alter table public.release_tasks
  add column if not exists task_code text,
  add column if not exists milestone_number integer,
  add column if not exists milestone_name text,
  add column if not exists priority text,
  add column if not exists depends_on_task_code text,
  add column if not exists content_pool_type text,
  add column if not exists icon_name text,
  add column if not exists user_input text,
  add column if not exists ai_output text,
  add column if not exists generation_attempt_log jsonb not null default '[]'::jsonb;

alter table public.release_tasks enable row level security;

drop policy if exists "Users can view their own release tasks" on public.release_tasks;
create policy "Users can view their own release tasks"
on public.release_tasks for select
using (auth.uid() = user_id);

drop policy if exists "Users can create their own release tasks" on public.release_tasks;
create policy "Users can create their own release tasks"
on public.release_tasks for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own release tasks" on public.release_tasks;
create policy "Users can update their own release tasks"
on public.release_tasks for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own release tasks" on public.release_tasks;
create policy "Users can delete their own release tasks"
on public.release_tasks for delete
using (auth.uid() = user_id);

create index if not exists release_tasks_release_due_order_idx
on public.release_tasks (release_id, due_date, sort_order);

create index if not exists release_tasks_user_release_idx
on public.release_tasks (user_id, release_id);

create unique index if not exists release_tasks_release_task_code_unique_idx
on public.release_tasks (release_id, task_code)
where task_code is not null;

create index if not exists release_tasks_release_milestone_due_order_idx
on public.release_tasks (release_id, milestone_number, due_date, sort_order);
