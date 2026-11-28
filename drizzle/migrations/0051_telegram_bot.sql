-- Telegram-бот: тот же чат кабинета в личке с ботом (дополнительный канал, веб-чат не меняется).
--
-- telegram_links       - привязка аккаунта к личному чату с ботом (один аккаунт - один чат и наоборот).
--                        Человек видит только свою строку (статус «Подключён» в кабинете); пишет только сервер.
-- telegram_link_codes  - одноразовые коды для ссылки t.me/<бот>?start=<код>: хранится только sha256-хэш,
--                        живут 15 минут, гасятся при привязке. Браузеру недоступны.
-- telegram_updates     - update_id входящих вебхуков: повтор того же апдейта Telegram не обрабатывается дважды.
-- telegram_outbox      - что уже отправлено в Telegram (ключ на пользователя): один и тот же ответ,
--                        ролик или предложение подписки не уходят дважды.
--
-- claim_telegram_link_code()  - атомарно: проверить код (не истёк, не использован), погасить, привязать чат.
-- set_profile_niche_as() / set_profile_brief_as() - те же функции профиля, что у кабинета, но от имени
--                        пользователя чата (auth.uid() подставляется внутри транзакции). Только service_role.
--
-- Всё, кроме SELECT своей строки telegram_links, доступно только service_role.
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.telegram_links (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  chat_id bigint NOT NULL UNIQUE,
  tg_user_id bigint NOT NULL,
  tg_username text CHECK (tg_username IS NULL OR char_length(tg_username) <= 64),
  tg_first_name text CHECK (tg_first_name IS NULL OR char_length(tg_first_name) <= 128),
  linked_at timestamptz NOT NULL DEFAULT now(),
  blocked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.telegram_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_links FROM anon, authenticated;
GRANT SELECT ON public.telegram_links TO authenticated;
GRANT ALL ON public.telegram_links TO service_role;
DROP POLICY IF EXISTS "telegram_links_select_own" ON public.telegram_links;
CREATE POLICY "telegram_links_select_own" ON public.telegram_links
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.telegram_link_codes (
  code_hash text PRIMARY KEY CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_link_codes_user_idx ON public.telegram_link_codes (user_id);
ALTER TABLE public.telegram_link_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_link_codes FROM anon, authenticated;
GRANT ALL ON public.telegram_link_codes TO service_role;

CREATE TABLE IF NOT EXISTS public.telegram_updates (
  update_id bigint PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_updates_received_idx ON public.telegram_updates (received_at);
ALTER TABLE public.telegram_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_updates FROM anon, authenticated;
GRANT ALL ON public.telegram_updates TO service_role;

CREATE TABLE IF NOT EXISTS public.telegram_outbox (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 200),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS telegram_outbox_sent_idx ON public.telegram_outbox (sent_at);
ALTER TABLE public.telegram_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_outbox FROM anon, authenticated;
GRANT ALL ON public.telegram_outbox TO service_role;

-- Привязка по одноразовому коду. Возвращает user_id или NULL (код неверный, истёк или уже использован).
CREATE OR REPLACE FUNCTION public.claim_telegram_link_code(
  p_code_hash text,
  p_chat_id bigint,
  p_tg_user_id bigint,
  p_tg_username text,
  p_tg_first_name text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user uuid;
BEGIN
  IF p_code_hash IS NULL OR p_chat_id IS NULL OR p_tg_user_id IS NULL THEN RETURN NULL; END IF;
  UPDATE public.telegram_link_codes
     SET used_at = now()
   WHERE code_hash = p_code_hash AND used_at IS NULL AND expires_at > now()
  RETURNING user_id INTO v_user;
  IF v_user IS NULL THEN RETURN NULL; END IF;
  -- Остальные коды этого человека больше не нужны.
  DELETE FROM public.telegram_link_codes WHERE user_id = v_user AND used_at IS NULL;
  -- Этот чат был привязан к другому аккаунту - переносим (один чат - один аккаунт).
  DELETE FROM public.telegram_links WHERE chat_id = p_chat_id AND user_id <> v_user;
  INSERT INTO public.telegram_links (user_id, chat_id, tg_user_id, tg_username, tg_first_name, linked_at, blocked_at, updated_at)
  VALUES (v_user, p_chat_id, p_tg_user_id, left(p_tg_username, 64), left(p_tg_first_name, 128), now(), NULL, now())
  ON CONFLICT (user_id) DO UPDATE SET
    chat_id = EXCLUDED.chat_id,
    tg_user_id = EXCLUDED.tg_user_id,
    tg_username = EXCLUDED.tg_username,
    tg_first_name = EXCLUDED.tg_first_name,
    linked_at = now(),
    blocked_at = NULL,
    updated_at = now();
  RETURN v_user;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_telegram_link_code(text, bigint, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_telegram_link_code(text, bigint, bigint, text, text) TO service_role;

-- Профиль из чата в Telegram: те же проверки, что у кабинета (set_profile_niche / set_profile_brief).
CREATE OR REPLACE FUNCTION public.set_profile_niche_as(p_user_id uuid, p_niche text, p_subtype text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'No user'; END IF;
  PERFORM set_config('request.jwt.claim.sub', p_user_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user_id::text, 'role', 'authenticated')::text, true);
  PERFORM public.set_profile_niche(p_niche, p_subtype);
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_niche_as(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_profile_niche_as(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.set_profile_brief_as(
  p_user_id uuid,
  p_about text,
  p_site_url text,
  p_product text,
  p_audience text,
  p_tone text,
  p_notes text[]
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'No user'; END IF;
  PERFORM set_config('request.jwt.claim.sub', p_user_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user_id::text, 'role', 'authenticated')::text, true);
  PERFORM public.set_profile_brief(p_about, p_site_url, p_product, p_audience, p_tone, p_notes);
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_brief_as(uuid, text, text, text, text, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_profile_brief_as(uuid, text, text, text, text, text, text[]) TO service_role;
