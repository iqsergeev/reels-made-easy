-- «Статистика» в кабинете: кэш метрик опубликованных роликов из Zernio.
-- Одна строка на пост Zernio и соцсеть. Пишет только сервер (service_role) при открытии
-- «Статистики», если строка старше часа; владелец читает свои строки.
--
-- views / comments / completion_rate / avg_watch_ms - из GET /v1/analytics (нужен пакет Analytics в Zernio).
-- code_word_comments - комментарии с кодовым словом из GET /v1/inbox/comments (нужен Inbox в Zernio).
-- *_state: ok - данные есть; pending - соцсеть ещё не отдала; not_connected - пакет в Zernio не подключён;
-- unavailable - соцсеть или аккаунт этого не отдаёт.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.post_stats (
  zernio_post_id text NOT NULL CHECK (char_length(zernio_post_id) <= 64),
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'facebook')),
  user_id uuid NOT NULL,
  platform_post_id text CHECK (platform_post_id IS NULL OR char_length(platform_post_id) <= 128),
  account_id text CHECK (account_id IS NULL OR char_length(account_id) <= 64),
  published_at timestamptz,
  code_word text CHECK (code_word IS NULL OR char_length(code_word) <= 40),
  views integer CHECK (views IS NULL OR views >= 0),
  comments integer CHECK (comments IS NULL OR comments >= 0),
  completion_rate real CHECK (completion_rate IS NULL OR (completion_rate >= 0 AND completion_rate <= 1)),
  avg_watch_ms integer CHECK (avg_watch_ms IS NULL OR avg_watch_ms >= 0),
  code_word_comments integer CHECK (code_word_comments IS NULL OR code_word_comments >= 0),
  analytics_state text NOT NULL DEFAULT 'pending'
    CHECK (analytics_state IN ('ok', 'pending', 'not_connected', 'unavailable')),
  comments_state text NOT NULL DEFAULT 'pending'
    CHECK (comments_state IN ('ok', 'pending', 'not_connected', 'unavailable')),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (zernio_post_id, platform)
);

CREATE INDEX IF NOT EXISTS post_stats_user_published_idx
  ON public.post_stats (user_id, published_at DESC);

ALTER TABLE public.post_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_stats FROM anon, authenticated;
GRANT SELECT ON public.post_stats TO authenticated;
GRANT ALL ON public.post_stats TO service_role;

DROP POLICY IF EXISTS post_stats_select_own ON public.post_stats;
CREATE POLICY post_stats_select_own ON public.post_stats
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
