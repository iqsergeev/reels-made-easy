-- «Кодовые слова»: боты, которые по кодовому слову в комментарии или в директе
-- присылают человеку ссылку (лид-магнит) в директ.
--
-- keyword_bots - один бот человека. Отправку делает Zernio (комментарий -> директ):
--   zernio_automation_ids - id автоматизаций Zernio (одна на аккаунт или по одной
--   на каждую выбранную публикацию). Пишет только сервер (service_role), владелец читает.
--   use_workshop_words - к словам бота добавляются кодовые слова роликов из цеха.
--   synced_keywords     - слова, которые сейчас стоят в Zernio (для пересинхронизации).
-- keyword_bot_followups - напоминание и допсообщение, отправленные одному человеку
--   (один раз на запуск, ключ - бот + запись журнала Zernio + вид).
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.keyword_bots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
  platform text NOT NULL CHECK (platform IN ('instagram', 'facebook')),
  zernio_account_id text NOT NULL CHECK (zernio_account_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  account_username text CHECK (account_username IS NULL OR char_length(account_username) <= 120),
  trigger text NOT NULL DEFAULT 'comment' CHECK (trigger IN ('comment', 'dm')),
  match_any boolean NOT NULL DEFAULT false,
  keywords text[] NOT NULL DEFAULT '{}' CHECK (cardinality(keywords) <= 20),
  exact_match boolean NOT NULL DEFAULT true,
  use_workshop_words boolean NOT NULL DEFAULT true,
  posts_scope text NOT NULL DEFAULT 'all' CHECK (posts_scope IN ('all', 'selected')),
  post_ids text[] NOT NULL DEFAULT '{}' CHECK (cardinality(post_ids) <= 10),
  check_follow boolean NOT NULL DEFAULT false,
  follow_text text NOT NULL DEFAULT '' CHECK (char_length(follow_text) <= 640),
  dm_text text NOT NULL DEFAULT '' CHECK (char_length(dm_text) <= 640),
  link_url text NOT NULL DEFAULT '' CHECK (char_length(link_url) <= 1000),
  link_title text NOT NULL DEFAULT '' CHECK (char_length(link_title) <= 20),
  comment_replies text[] NOT NULL DEFAULT '{}' CHECK (cardinality(comment_replies) <= 6),
  reminder_enabled boolean NOT NULL DEFAULT false,
  reminder_text text NOT NULL DEFAULT '' CHECK (char_length(reminder_text) <= 640),
  extra_enabled boolean NOT NULL DEFAULT false,
  extra_text text NOT NULL DEFAULT '' CHECK (char_length(extra_text) <= 640),
  extra_delay_minutes integer NOT NULL DEFAULT 60 CHECK (extra_delay_minutes BETWEEN 1 AND 1380),
  is_active boolean NOT NULL DEFAULT true,
  zernio_automation_ids text[] NOT NULL DEFAULT '{}',
  synced_keywords text[] NOT NULL DEFAULT '{}',
  sync_error text CHECK (sync_error IS NULL OR char_length(sync_error) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS keyword_bots_user_idx ON public.keyword_bots (user_id, created_at);

ALTER TABLE public.keyword_bots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.keyword_bots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.keyword_bots TO authenticated;
GRANT ALL ON public.keyword_bots TO service_role;
DROP POLICY IF EXISTS keyword_bots_select_own ON public.keyword_bots;
CREATE POLICY keyword_bots_select_own ON public.keyword_bots
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.keyword_bot_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id uuid NOT NULL REFERENCES public.keyword_bots (id) ON DELETE CASCADE,
  log_id text NOT NULL CHECK (char_length(log_id) <= 64),
  kind text NOT NULL CHECK (kind IN ('reminder', 'extra')),
  status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  error text CHECK (error IS NULL OR char_length(error) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT keyword_bot_followups_uniq UNIQUE (bot_id, log_id, kind)
);

ALTER TABLE public.keyword_bot_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.keyword_bot_followups FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.keyword_bot_followups TO service_role;
