-- Реферальная программа: ссылка, приглашённые и начисления 50% с их оплат.
--
-- Ссылка по умолчанию выключена у всех. Включается строкой в referrers по почте
-- (человек может быть ещё не зарегистрирован - user_id привяжется при первом
-- открытии «Профиля»). Пример включения (SQL Editor, роль postgres/service_role):
--
--   INSERT INTO public.referrers (email) VALUES (lower(trim('partner@example.com')))
--   ON CONFLICT (email) DO UPDATE SET enabled = true;
--
-- Выключить: UPDATE public.referrers SET enabled = false WHERE email = 'partner@example.com';
--
-- referrals - кто пришёл по чьей ссылке. Один приглашённый - один пригласивший,
-- привязка только к новому аккаунту (не старше REFERRAL_CLAIM_WINDOW = 3 дня),
-- самореферал запрещён (по user_id и по почте).
--
-- referral_earnings - начисления: 50% от каждой успешной оплаты приглашённого
-- (вебхук lava.top). Уникально по payment_id (contractId lava.top) - повтор
-- вебхука второй раз не начисляет. Выплата вручную, в кабинете только баланс.
--
-- RLS: клиент читает только свои строки (свою ссылку, своих приглашённых, свои
-- начисления). Писать клиент не может: привязка - через claim_referral(),
-- начисления - только service_role (record_referral_earning()).
--
-- Идемпотентна. На живую базу этим PR не применяется: только файл в репозитории.
-- Без неё кабинет работает как раньше, блок «Реферальная ссылка» скрыт у всех.

CREATE TABLE IF NOT EXISTS public.referrers (
  email text PRIMARY KEY CHECK (email = lower(trim(email)) AND char_length(email) BETWEEN 3 AND 255),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  code text NOT NULL UNIQUE
    DEFAULT substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8)
    CHECK (code ~ '^[a-z0-9]{4,32}$'),
  enabled boolean NOT NULL DEFAULT true,
  reward_percent integer NOT NULL DEFAULT 50 CHECK (reward_percent BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  referred_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referrals_no_self CHECK (referred_user_id <> referrer_user_id)
);
CREATE INDEX IF NOT EXISTS referrals_referrer ON public.referrals (referrer_user_id);

CREATE TABLE IF NOT EXISTS public.referral_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id text NOT NULL UNIQUE CHECK (char_length(payment_id) BETWEEN 1 AND 100),
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (char_length(event_type) <= 100),
  payment_amount numeric(12, 2) NOT NULL CHECK (payment_amount >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reward_amount numeric(12, 2) NOT NULL CHECK (reward_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referral_earnings_referrer ON public.referral_earnings (referrer_user_id);

ALTER TABLE public.referrers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_earnings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.referrers, public.referrals, public.referral_earnings FROM anon, authenticated;
GRANT SELECT ON public.referrers, public.referrals, public.referral_earnings TO authenticated;
GRANT ALL ON public.referrers, public.referrals, public.referral_earnings TO service_role;

DROP POLICY IF EXISTS "Read own referrer row" ON public.referrers;
CREATE POLICY "Read own referrer row" ON public.referrers FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Referrer reads own referrals" ON public.referrals;
CREATE POLICY "Referrer reads own referrals" ON public.referrals FOR SELECT TO authenticated
  USING (referrer_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Referrer reads own earnings" ON public.referral_earnings;
CREATE POLICY "Referrer reads own earnings" ON public.referral_earnings FOR SELECT TO authenticated
  USING (referrer_user_id = (SELECT auth.uid()));

-- Привязка нового аккаунта к коду из ссылки. Возвращает статус, ничего не раскрывая о пригласившем.
CREATE OR REPLACE FUNCTION public.claim_referral(p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_created timestamptz;
  v_ref_email text;
  v_ref_uid uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN 'unauthorized'; END IF;
  IF p_code IS NULL OR lower(p_code) !~ '^[a-z0-9]{4,32}$' THEN RETURN 'bad_code'; END IF;
  IF EXISTS (SELECT 1 FROM public.referrals WHERE referred_user_id = v_uid) THEN RETURN 'already'; END IF;
  SELECT lower(email), created_at INTO v_email, v_created FROM auth.users WHERE id = v_uid;
  IF v_created < now() - interval '3 days' THEN RETURN 'too_old'; END IF;
  SELECT r.email, r.user_id INTO v_ref_email, v_ref_uid
    FROM public.referrers r WHERE r.code = lower(p_code) AND r.enabled;
  IF v_ref_email IS NULL THEN RETURN 'unknown_code'; END IF;
  IF v_ref_email = v_email OR v_ref_uid = v_uid THEN RETURN 'self'; END IF;
  IF v_ref_uid IS NULL THEN
    -- Пригласивший ещё не открывал «Профиль»: ищем его аккаунт по почте.
    SELECT u.id INTO v_ref_uid FROM auth.users u WHERE lower(u.email) = v_ref_email;
    IF v_ref_uid IS NULL THEN RETURN 'unknown_code'; END IF;
    IF v_ref_uid = v_uid THEN RETURN 'self'; END IF;
    UPDATE public.referrers SET user_id = v_ref_uid WHERE email = v_ref_email AND user_id IS NULL;
  END IF;
  INSERT INTO public.referrals (referred_user_id, referrer_user_id, code)
  VALUES (v_uid, v_ref_uid, lower(p_code))
  ON CONFLICT (referred_user_id) DO NOTHING;
  RETURN 'claimed';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_referral(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_referral(text) TO authenticated;

-- Сводка для «Профиля». Пусто, если у пользователя реферальной ссылки нет.
CREATE OR REPLACE FUNCTION public.referral_summary()
RETURNS TABLE (code text, invited bigint, paid bigint, balance numeric, currency text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_code text;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  -- Флаг включили по почте до регистрации: привязываем аккаунт.
  UPDATE public.referrers SET user_id = v_uid WHERE email = v_email AND user_id IS NULL;
  SELECT r.code INTO v_code FROM public.referrers r WHERE r.user_id = v_uid AND r.enabled;
  IF v_code IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT
    v_code,
    (SELECT count(*) FROM public.referrals x WHERE x.referrer_user_id = v_uid),
    (SELECT count(DISTINCT e.referred_user_id) FROM public.referral_earnings e WHERE e.referrer_user_id = v_uid),
    COALESCE((SELECT sum(e.reward_amount) FROM public.referral_earnings e WHERE e.referrer_user_id = v_uid AND e.currency = 'RUB'), 0),
    'RUB'::text;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.referral_summary() TO authenticated;

-- Начисление с успешной оплаты (вызывает только сервер после обработки вебхука lava.top).
CREATE OR REPLACE FUNCTION public.record_referral_earning(
  p_email text, p_payment_id text, p_event_type text, p_amount numeric, p_currency text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid;
  v_referrer uuid;
  v_percent integer;
  v_count integer;
BEGIN
  IF p_payment_id IS NULL OR p_amount IS NULL OR p_amount < 0 OR p_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'Invalid referral earning';
  END IF;
  SELECT id INTO v_uid FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_uid IS NULL THEN RETURN 'user_not_found'; END IF;
  SELECT referrer_user_id INTO v_referrer FROM public.referrals WHERE referred_user_id = v_uid;
  IF v_referrer IS NULL THEN RETURN 'not_referred'; END IF;
  SELECT reward_percent INTO v_percent FROM public.referrers WHERE user_id = v_referrer;
  v_percent := COALESCE(v_percent, 50);
  INSERT INTO public.referral_earnings
    (payment_id, referrer_user_id, referred_user_id, event_type, payment_amount, currency, reward_amount)
  VALUES (p_payment_id, v_referrer, v_uid, p_event_type, round(p_amount, 2), p_currency,
          round(p_amount * v_percent / 100.0, 2))
  ON CONFLICT (payment_id) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate'; END IF;
  RETURN 'recorded';
END;
$$;
REVOKE ALL ON FUNCTION public.record_referral_earning(text, text, text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_earning(text, text, text, numeric, text) TO service_role;
