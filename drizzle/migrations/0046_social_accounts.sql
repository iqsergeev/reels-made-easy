-- Несколько аккаунтов Instagram и TikTok у одного человека.
--
-- social_accounts - каждый подключённый через Zernio аккаунт отдельной строкой:
--   platform          - instagram | tiktok;
--   zernio_account_id - id аккаунта в профиле Zernio этого человека (уникален);
--   autopilot         - автопилот ставит ролики в этот аккаунт (по умолчанию да).
-- Старые поля profiles.zernio_account_id / zernio_tiktok_account_id остаются «основным»
-- аккаунтом сети (музыка, пробные Reels, разбор профиля); их держит сервер.
-- Сколько аккаунтов можно подключить, решает сервер: без подписки - один на сеть,
-- с подпиской - без ограничения.
-- Существующие подключения переносятся сюда без потерь.
--
-- reel_output_publications.account_id - в какой аккаунт ушёл ролик ('' у старых строк
-- без аккаунта). Ключ строки теперь (output_id, platform, account_id): один ролик
-- может выйти в нескольких аккаунтах одной сети.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok')),
  zernio_account_id text NOT NULL CHECK (zernio_account_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  username text,
  autopilot boolean NOT NULL DEFAULT true,
  connected_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_accounts_zernio_uniq UNIQUE (zernio_account_id)
);
CREATE INDEX IF NOT EXISTS social_accounts_user_idx ON public.social_accounts (user_id, platform, connected_at);

ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.social_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.social_accounts TO authenticated;
GRANT ALL ON public.social_accounts TO service_role;
DROP POLICY IF EXISTS social_accounts_select_own ON public.social_accounts;
CREATE POLICY social_accounts_select_own ON public.social_accounts
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Перенос уже подключённых аккаунтов из profiles.
INSERT INTO public.social_accounts (user_id, platform, zernio_account_id, username, connected_at)
SELECT p.user_id, 'instagram', p.zernio_account_id, NULLIF(p.instagram_username, ''),
       COALESCE(p.instagram_connected_at, now())
FROM public.profiles p
WHERE p.zernio_account_id ~ '^[A-Za-z0-9_-]{1,64}$'
ON CONFLICT (zernio_account_id) DO NOTHING;

INSERT INTO public.social_accounts (user_id, platform, zernio_account_id, username, connected_at)
SELECT p.user_id, 'tiktok', p.zernio_tiktok_account_id, NULLIF(p.tiktok_username, ''),
       COALESCE(p.tiktok_connected_at, now())
FROM public.profiles p
WHERE p.zernio_tiktok_account_id ~ '^[A-Za-z0-9_-]{1,64}$'
ON CONFLICT (zernio_account_id) DO NOTHING;

-- Публикации по аккаунтам.
ALTER TABLE public.reel_output_publications ADD COLUMN IF NOT EXISTS account_id text NOT NULL DEFAULT '';

-- Старые строки: аккаунт, который сейчас основной в этой сети.
UPDATE public.reel_output_publications r
SET account_id = CASE r.platform
    WHEN 'instagram' THEN COALESCE(p.zernio_account_id, '')
    WHEN 'tiktok' THEN COALESCE(p.zernio_tiktok_account_id, '')
    ELSE COALESCE(p.zernio_facebook_account_id, '')
  END
FROM public.reel_batch_outputs o
JOIN public.reel_batches b ON b.id = o.batch_id
JOIN public.profiles p ON p.user_id = b.user_id
WHERE o.id = r.output_id AND r.account_id = '';

ALTER TABLE public.reel_output_publications DROP CONSTRAINT IF EXISTS reel_output_publications_pkey;
ALTER TABLE public.reel_output_publications
  ADD CONSTRAINT reel_output_publications_pkey PRIMARY KEY (output_id, platform, account_id);
