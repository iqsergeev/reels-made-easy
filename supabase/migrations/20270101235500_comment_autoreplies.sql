-- Умные автоответы OKI на комментарии под роликами и постами в Instagram.
-- Настройки на каждый подключённый аккаунт (по умолчанию выключены) + журнал ответов с идемпотентностью.

create table if not exists public.comment_autoreply_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  zernio_account_id text not null,
  platform text not null default 'instagram',
  account_username text not null default '',
  enabled boolean not null default false,
  enabled_at timestamptz,
  paused_reason text,
  tone text not null default 'auto',
  ask_question boolean not null default true,
  ignore_words text[] not null default '{}',
  daily_limit integer not null default 30,
  last_polled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comment_autoreply_settings_user_account_uq unique (user_id, zernio_account_id),
  constraint comment_autoreply_settings_tone_chk check (tone in ('auto', 'friendly', 'expert', 'humorous')),
  constraint comment_autoreply_settings_daily_limit_chk check (daily_limit >= 1 and daily_limit <= 200)
);

create index if not exists comment_autoreply_settings_enabled_idx
  on public.comment_autoreply_settings (zernio_account_id)
  where enabled = true;

create table if not exists public.comment_autoreply_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  zernio_account_id text not null,
  platform text not null default 'instagram',
  post_id text not null,
  post_caption text,
  post_url text,
  comment_id text not null,
  commenter_username text,
  comment_text text not null,
  comment_created_at timestamptz,
  reply_text text,
  reply_comment_id text,
  status text not null default 'pending',
  skip_reason text,
  credits_charged integer not null default 0,
  scheduled_for timestamptz not null default now(),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  constraint comment_autoreply_logs_account_comment_uq unique (zernio_account_id, comment_id),
  constraint comment_autoreply_logs_status_chk check (status in ('pending', 'sent', 'skipped', 'failed'))
);

create index if not exists comment_autoreply_logs_user_created_idx
  on public.comment_autoreply_logs (user_id, created_at desc);

create index if not exists comment_autoreply_logs_pending_idx
  on public.comment_autoreply_logs (scheduled_for asc)
  where status = 'pending';

create index if not exists comment_autoreply_logs_daily_count_idx
  on public.comment_autoreply_logs (user_id, zernio_account_id, replied_at desc)
  where status = 'sent';

alter table public.comment_autoreply_settings enable row level security;
alter table public.comment_autoreply_logs enable row level security;

drop policy if exists "comment_autoreply_settings_own_all" on public.comment_autoreply_settings;
create policy "comment_autoreply_settings_own_all"
  on public.comment_autoreply_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "comment_autoreply_logs_own_select" on public.comment_autoreply_logs;
create policy "comment_autoreply_logs_own_select"
  on public.comment_autoreply_logs
  for select
  using (auth.uid() = user_id);
