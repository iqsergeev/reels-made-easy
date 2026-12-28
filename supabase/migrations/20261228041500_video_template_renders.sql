-- 1-клик видео-шаблоны: очередь рендера, биллинг и возврат кредитов при ошибке.
create table if not exists public.video_template_renders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  template_id text not null,
  template_name text not null default '',
  template_json jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed')),
  source_video_path text not null,
  voice_audio_path text,
  music_audio_path text,
  script_text text not null,
  tts_text text,
  caption_text text not null,
  language text not null default 'ru',
  slot_values jsonb not null default '{}'::jsonb,
  output_path text,
  duration_sec numeric,
  credits_charged integer not null default 15 check (credits_charged >= 0),
  credits_refunded boolean not null default false,
  qa_json jsonb,
  error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists video_template_renders_queue_idx
  on public.video_template_renders (status, created_at)
  where status = 'queued';

create index if not exists video_template_renders_user_created_idx
  on public.video_template_renders (user_id, created_at desc);

alter table public.video_template_renders enable row level security;

drop policy if exists "Users read own video template renders" on public.video_template_renders;
create policy "Users read own video template renders"
  on public.video_template_renders
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Атомарный захват следующей задачи из очереди (FOR UPDATE SKIP LOCKED).
create or replace function public.claim_video_template_render()
returns setof public.video_template_renders
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed public.video_template_renders;
begin
  select *
    into claimed
    from public.video_template_renders
   where status = 'queued'
   order by created_at asc
   for update skip locked
   limit 1;

  if not found then
    return;
  end if;

  update public.video_template_renders
     set status = 'processing',
         attempts = attempts + 1,
         started_at = now(),
         updated_at = now()
   where id = claimed.id
   returning * into claimed;

  return next claimed;
end;
$$;

revoke all on function public.claim_video_template_render() from public, anon, authenticated;
grant execute on function public.claim_video_template_render() to service_role;
