-- Отключение соцсетей: пометка «аккаунт отключился» для предупреждения в кабинете. Только аддитивно.
-- Пишет и читает только сервер (service_role): вебхук об отключении и проверка аккаунтов при открытии кабинета.
CREATE TABLE IF NOT EXISTS public.social_account_disconnects (
  account_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  username text,
  profile_id text,
  reason text,
  source text NOT NULL DEFAULT 'webhook',
  disconnected_at timestamptz NOT NULL DEFAULT now(),
  cleared_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_account_disconnects_user_idx
  ON public.social_account_disconnects (user_id) WHERE cleared_at IS NULL;
ALTER TABLE public.social_account_disconnects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.social_account_disconnects FROM anon, authenticated;
GRANT ALL ON public.social_account_disconnects TO service_role;
