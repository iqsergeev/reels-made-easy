-- «Разбор аккаунта» (1.457): разовый разбор привязанного Instagram на сервере.
--
-- account_analyses - один бренд-профиль на аккаунт человека (upsert по user_id + account_key), текст до 10 000 символов
-- вместе со ссылками, статус разбора и сводные цифры (stats). account_reels - рилсы аккаунта с метриками и ссылками.
-- RLS: человек читает только свои строки; из клиента правит только текст бренд-профиля (грант на колонки).
-- Пишет разбор сервер (service_role). Запуск разбора - account_analysis_claim: атомарно, не чаще раза в сутки. Идемпотентна.

CREATE TABLE IF NOT EXISTS public.account_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_key text NOT NULL CHECK (char_length(account_key) BETWEEN 3 AND 120),
  username text,
  brand_profile text CHECK (brand_profile IS NULL OR char_length(brand_profile) <= 10000),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  error text,
  model text,
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz,
  analyzed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, account_key)
);

CREATE TABLE IF NOT EXISTS public.account_reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_key text NOT NULL,
  media_id text NOT NULL,
  permalink text CHECK (permalink IS NULL OR permalink LIKE 'https://www.instagram.com/%'),
  caption text,
  published_at timestamptz,
  views bigint,
  reach bigint,
  saved bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, account_key, media_id)
);
CREATE INDEX IF NOT EXISTS account_reels_owner_idx ON public.account_reels (user_id, account_key, published_at DESC);

ALTER TABLE public.account_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_reels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_analyses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.account_reels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_analyses TO authenticated;
GRANT UPDATE (brand_profile, updated_at) ON public.account_analyses TO authenticated;
GRANT SELECT ON public.account_reels TO authenticated;
GRANT ALL ON public.account_analyses TO service_role;
GRANT ALL ON public.account_reels TO service_role;

DROP POLICY IF EXISTS account_analyses_own_select ON public.account_analyses;
CREATE POLICY account_analyses_own_select ON public.account_analyses
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS account_analyses_own_update ON public.account_analyses;
CREATE POLICY account_analyses_own_update ON public.account_analyses
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS account_reels_own_select ON public.account_reels;
CREATE POLICY account_reels_own_select ON public.account_reels
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Запуск разбора: строка создаётся или переводится в queued, только если сейчас не идёт разбор (до 15 минут)
-- и последний удачный был больше суток назад. Возвращает id строки или NULL (занято / рано).
CREATE OR REPLACE FUNCTION public.account_analysis_claim(p_user uuid, p_key text, p_username text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.account_analyses AS a (user_id, account_key, username, status, error, started_at, updated_at)
  VALUES (p_user, p_key, p_username, 'queued', NULL, now(), now())
  ON CONFLICT (user_id, account_key) DO UPDATE
    SET status = 'queued', error = NULL, started_at = now(), updated_at = now(),
        username = COALESCE(EXCLUDED.username, a.username)
    WHERE NOT (a.status IN ('queued', 'running') AND a.started_at > now() - interval '15 minutes')
      AND NOT (a.status = 'completed' AND a.analyzed_at > now() - interval '24 hours')
  RETURNING a.id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.account_analysis_claim(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_analysis_claim(uuid, text, text) TO service_role;
