-- Динамический каталог видеошаблонов (общие для всех от админа + личные от пользователя)
-- и поддержка 2-шагового режима photo_to_video_montage с автосохранением в «Мой контент».

create table if not exists public.video_templates (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  scope text not null default 'global' check (scope in ('global', 'user')),
  owner_user_id uuid references auth.users(id) on delete cascade,
  title_ru text not null,
  title_en text not null,
  description_ru text not null default '',
  description_en text not null default '',
  category text not null default 'viral',
  mode text not null check (mode in ('video_montage', 'photo_to_video_montage')),
  preview_url text,
  source_video_url text,
  reference_keyframes_json jsonb not null default '[]'::jsonb,
  visual_blueprint_json jsonb not null default '{}'::jsonb,
  spec_json jsonb not null,
  input_schema_json jsonb not null default '[]'::jsonb,
  ai_prompt_template text,
  credits_cost integer not null default 15 check (credits_cost >= 1),
  is_published boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists video_templates_global_pub_idx
  on public.video_templates (scope, is_published, created_at desc);

create index if not exists video_templates_user_owner_idx
  on public.video_templates (owner_user_id, created_at desc)
  where scope = 'user';

alter table public.video_templates enable row level security;

drop policy if exists "Users read published global or own video templates" on public.video_templates;
create policy "Users read published global or own video templates"
  on public.video_templates
  for select
  to authenticated
  using (
    (scope = 'global' and is_published = true)
    or (scope = 'user' and owner_user_id = auth.uid())
  );

-- Расширяем очередь рендера под 2-шаговый режим (оживление фото -> монтаж) и связь с «Моим контентом».
alter table public.video_template_renders
  add column if not exists mode text not null default 'video_montage',
  add column if not exists stage text not null default 'montage',
  add column if not exists source_photo_path text,
  add column if not exists ai_generation_id text,
  add column if not exists ai_provider text,
  add column if not exists ai_prompt text,
  add column if not exists generated_content_id uuid;

alter table public.video_template_renders
  alter column source_video_path drop not null;

alter table public.video_template_renders
  drop constraint if exists video_template_renders_status_check;

alter table public.video_template_renders
  add constraint video_template_renders_status_check
  check (status in ('generating_video', 'queued', 'processing', 'ready', 'failed'));

create index if not exists video_template_renders_generating_idx
  on public.video_template_renders (user_id, status, created_at)
  where status = 'generating_video';
