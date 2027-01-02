-- Задачи «Монтаж из твоих видео» в чате OKI: хранение исходников, брифа, плана монтажа, списаний и правок без повторной загрузки.
create table if not exists public.video_montage_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed')),
  stage text not null default 'Подготовка',
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  clips_json jsonb not null default '[]'::jsonb,
  brief_json jsonb not null default '{}'::jsonb,
  plan_json jsonb,
  speech_detected boolean not null default false,
  base_video_path text,
  output_path text,
  output_duration_sec numeric,
  generated_content_id uuid,
  trim_start_sec numeric not null default 0,
  trim_end_sec numeric,
  credits_charged integer not null default 0,
  credits_refunded boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists video_montage_jobs_user_created_idx
  on public.video_montage_jobs (user_id, created_at desc);

alter table public.video_montage_jobs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'video_montage_jobs' and policyname = 'video_montage_jobs_owner_all'
  ) then
    create policy video_montage_jobs_owner_all
      on public.video_montage_jobs
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;
