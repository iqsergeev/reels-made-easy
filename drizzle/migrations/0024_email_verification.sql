-- Подтверждение почты на уровне приложения (поверх автоподтверждения Supabase Auth).
--
-- Supabase по-прежнему подтверждает почту при регистрации сам (человек сразу в кабинете,
-- воронка не меняется). Своё подтверждение: в «Аккаунте» статус «Не подтверждена» и кнопка
-- «Подтвердить» -> письмо со ссылкой -> переход -> «Подтверждена».
--
-- email_verification_tokens: одноразовые токены. Храним только SHA-256 токена (сам токен
-- есть лишь в письме), срок жизни - expires_at (сервер ставит 24 часа), used_at - когда
-- использован. Писать и читать может только service_role (серверные функции сайта):
-- RLS включена без политик, права у anon/authenticated сняты.
--
-- profiles.email_verified_at / email_verified_for: когда и какая почта подтверждена.
-- Если администратор сменит почту, статус снова станет «Не подтверждена» (адрес другой).
-- Клиент читает эти колонки вместе со своей строкой profiles (RLS уже есть), писать не может.
--
-- Номер после реферальной миграции 0023. Идемпотентна. На живую базу этим PR не применяется.
-- Без неё кабинет работает как раньше, блок статуса почты скрыт.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_verified_for text;

CREATE TABLE IF NOT EXISTS public.email_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 255),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CONSTRAINT email_verification_tokens_ttl CHECK (expires_at > created_at AND expires_at <= created_at + interval '7 days')
);
CREATE INDEX IF NOT EXISTS email_verification_tokens_user_recent
  ON public.email_verification_tokens (user_id, created_at DESC);

ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_verification_tokens FROM anon, authenticated;
GRANT ALL ON public.email_verification_tokens TO service_role;
