-- Реферальная программа для всех: «Пригласи друга» (раздел ?section=referral).
--
-- Раньше (0023) ссылка включалась вручную строкой в referrers. Теперь у каждого
-- профиля есть свой код: существующим выдаём сразу, новым - при первом открытии
-- раздела (referral_summary). Новые ссылки - 20% с каждой оплаты друга
-- (reward_percent по умолчанию 20). Строки, заведённые вручную раньше, сохраняют
-- свой процент. enabled = false по-прежнему выключает ссылку человека.
--
-- Добавляется:
--   referrers.clicks          - переходы по ссылке (track_referral_click, только сервер);
--   referral_summary()        - + clicks, earned (всего начислено), reward_percent;
--   referral_history()        - начисления с маскированной почтой друга (iq***@gmail.com).
--
-- Баланс = сумма начислений (numeric(12,2), до копейки). Вывода и оплаты балансом нет.
-- Писать клиент по-прежнему ничего не может: начисления - только service_role.
--
-- Идемпотентна.

ALTER TABLE public.referrers ALTER COLUMN reward_percent SET DEFAULT 20;
ALTER TABLE public.referrers ADD COLUMN IF NOT EXISTS clicks bigint NOT NULL DEFAULT 0;
ALTER TABLE public.referrers DROP CONSTRAINT IF EXISTS referrers_clicks_nonneg;
ALTER TABLE public.referrers ADD CONSTRAINT referrers_clicks_nonneg CHECK (clicks >= 0);

-- Код для пользователя: уже есть - отдаём, нет - создаём (повтор при совпадении кода).
CREATE OR REPLACE FUNCTION public.ensure_referrer(p_uid uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_email text;
  v_code text;
  v_try integer := 0;
BEGIN
  IF p_uid IS NULL THEN RETURN NULL; END IF;
  SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id = p_uid;
  IF v_email IS NULL OR char_length(v_email) NOT BETWEEN 3 AND 255 THEN RETURN NULL; END IF;
  -- Строка, заведённая по почте до регистрации: привязываем аккаунт.
  UPDATE public.referrers SET user_id = p_uid WHERE email = v_email AND user_id IS NULL;
  SELECT r.code INTO v_code FROM public.referrers r WHERE r.user_id = p_uid;
  IF v_code IS NOT NULL THEN RETURN v_code; END IF;
  IF EXISTS (SELECT 1 FROM public.referrers r WHERE r.email = v_email) THEN RETURN NULL; END IF;
  LOOP
    v_try := v_try + 1;
    BEGIN
      INSERT INTO public.referrers (email, user_id, code)
      VALUES (v_email, p_uid, substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8))
      RETURNING code INTO v_code;
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 5 THEN RETURN NULL; END IF;
    END;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.ensure_referrer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_referrer(uuid) TO service_role;

-- Коды всем, у кого их ещё нет.
DO $$
DECLARE u record;
BEGIN
  FOR u IN SELECT id FROM auth.users WHERE email IS NOT NULL LOOP
    PERFORM public.ensure_referrer(u.id);
  END LOOP;
END $$;

-- Сводка для раздела «Пригласи друга». Пусто - ссылка у человека выключена.
DROP FUNCTION IF EXISTS public.referral_summary();
CREATE FUNCTION public.referral_summary()
RETURNS TABLE (
  code text, invited bigint, paid bigint, balance numeric, currency text,
  clicks bigint, earned numeric, reward_percent integer
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  PERFORM public.ensure_referrer(v_uid);
  RETURN QUERY SELECT
    r.code,
    (SELECT count(*) FROM public.referrals x WHERE x.referrer_user_id = v_uid),
    (SELECT count(DISTINCT e.referred_user_id) FROM public.referral_earnings e
      WHERE e.referrer_user_id = v_uid AND e.reward_amount > 0),
    COALESCE((SELECT sum(e.reward_amount) FROM public.referral_earnings e
      WHERE e.referrer_user_id = v_uid AND e.currency = 'RUB'), 0),
    'RUB'::text,
    r.clicks,
    COALESCE((SELECT sum(e.reward_amount) FROM public.referral_earnings e
      WHERE e.referrer_user_id = v_uid AND e.currency = 'RUB' AND e.reward_amount > 0), 0),
    r.reward_percent
  FROM public.referrers r
  WHERE r.user_id = v_uid AND r.enabled;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.referral_summary() TO authenticated;

-- Начисления пригласившему, новые сверху. Почта друга - только маской.
CREATE OR REPLACE FUNCTION public.referral_history()
RETURNS TABLE (created_at timestamptz, reward_amount numeric, payment_amount numeric, currency text, event_type text, friend text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.created_at, e.reward_amount, e.payment_amount, e.currency, e.event_type,
         CASE WHEN u.email IS NULL OR position('@' IN u.email) = 0 THEN '***'
              ELSE left(split_part(lower(u.email), '@', 1), 2) || '***@' || split_part(lower(u.email), '@', 2)
         END
  FROM public.referral_earnings e
  LEFT JOIN auth.users u ON u.id = e.referred_user_id
  WHERE e.referrer_user_id = auth.uid()
  ORDER BY e.created_at DESC
  LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.referral_history() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.referral_history() TO authenticated;

-- Переход по ссылке (сервер зовёт один раз на браузер). Неизвестный или выключенный код - ничего.
CREATE OR REPLACE FUNCTION public.track_referral_click(p_code text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  IF p_code IS NULL OR lower(p_code) !~ '^[a-z0-9]{4,32}$' THEN RETURN false; END IF;
  UPDATE public.referrers SET clicks = clicks + 1 WHERE code = lower(p_code) AND enabled;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.track_referral_click(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_referral_click(text) TO service_role;

-- Начисление: процент пригласившего, по умолчанию 20. Остальное как в 0023
-- (уникально по payment_id - повтор вебхука второй раз не начисляет).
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
  IF v_referrer = v_uid THEN RETURN 'self'; END IF;
  SELECT reward_percent INTO v_percent FROM public.referrers WHERE user_id = v_referrer;
  v_percent := COALESCE(v_percent, 20);
  INSERT INTO public.referral_earnings
    (payment_id, referrer_user_id, referred_user_id, event_type, payment_amount, currency, reward_amount)
  VALUES (p_payment_id, v_referrer, v_uid, p_event_type, round(p_amount, 2), p_currency,
          round(round(p_amount, 2) * v_percent / 100.0, 2))
  ON CONFLICT (payment_id) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate'; END IF;
  RETURN 'recorded';
END;
$$;
REVOKE ALL ON FUNCTION public.record_referral_earning(text, text, text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_earning(text, text, text, numeric, text) TO service_role;
