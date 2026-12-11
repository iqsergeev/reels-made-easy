-- Реферальная программа для блогеров: 20% только с ПЕРВОЙ оплаты приглашённого,
-- журнал денег только на добавление, удержание и защита от накруток.
--
-- referral_ledger - журнал начислений. Строки только добавляются: UPDATE, DELETE и
-- TRUNCATE запрещены правами и триггером. Исправления - новой строкой:
--   accrual  - начисление с первой оплаты (одно на приглашённого, одно на платёж);
--   reversal - отмена начисления (возврат оплаты, накрутка, тест) со ссылкой на accrual;
--   approval - ручное подтверждение начисления, ушедшего на проверку (flagged).
-- Без внешних ключей на auth.users: удаление аккаунта не трогает записи о деньгах.
--
-- Пороги (процент, удержание, лимиты) приходят из src/lib/referral-config.ts:
-- функции ниже доступны только серверу (service_role), клиент пороги не передаст.
-- Старый путь «20% с каждой оплаты» (record_referral_earning) удалён; referral_earnings
-- (на живой базе пустая) тоже закрыта на изменение.
--
-- Идемпотентна.

-- Нормализация почты: регистр, +алиасы, точки в gmail, зеркала yandex.
CREATE OR REPLACE FUNCTION public.referral_norm_email(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN a.e IS NULL OR position('@' IN a.e) = 0 THEN a.e ELSE
    (CASE WHEN b.dom IN ('gmail.com', 'googlemail.com') THEN replace(b.loc, '.', '') ELSE b.loc END) || '@' ||
    (CASE WHEN b.dom = 'googlemail.com' THEN 'gmail.com'
          WHEN b.dom IN ('ya.ru', 'yandex.com', 'yandex.by', 'yandex.kz', 'yandex.ua') THEN 'yandex.ru'
          ELSE b.dom END)
  END
  FROM (SELECT lower(trim(p)) AS e) a,
  LATERAL (SELECT split_part(split_part(a.e, '@', 1), '+', 1) AS loc, split_part(a.e, '@', 2) AS dom) b;
$$;

-- Почтовые сервисы для всех: совпадение такого домена у блогера и друга - не повод для проверки.
CREATE OR REPLACE FUNCTION public.referral_public_domain(p_domain text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT lower(coalesce(p_domain, '')) IN ('gmail.com', 'yandex.ru', 'mail.ru', 'bk.ru', 'inbox.ru', 'list.ru',
    'internet.ru', 'rambler.ru', 'icloud.com', 'me.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
    'proton.me', 'protonmail.com', 'vk.com');
$$;

-- Отпечатки (хеш IP и устройства) - для поиска самореферала с того же устройства.
CREATE TABLE IF NOT EXISTS public.referral_fingerprints (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ip_hash text NOT NULL DEFAULT '' CHECK (char_length(ip_hash) <= 128),
  device_hash text NOT NULL DEFAULT '' CHECK (char_length(device_hash) <= 128),
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ip_hash, device_hash)
);
ALTER TABLE public.referral_fingerprints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_fingerprints FROM anon, authenticated;
GRANT ALL ON public.referral_fingerprints TO service_role;

-- Переходы по ссылкам (для лимита с одного IP и уникальных переходов).
CREATE TABLE IF NOT EXISTS public.referral_click_log (
  id bigserial PRIMARY KEY,
  code text NOT NULL,
  ip_hash text NOT NULL CHECK (char_length(ip_hash) <= 128),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referral_click_log_ip ON public.referral_click_log (ip_hash, created_at);
ALTER TABLE public.referral_click_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_click_log FROM anon, authenticated;
GRANT ALL ON public.referral_click_log TO service_role;
GRANT USAGE ON SEQUENCE public.referral_click_log_id_seq TO service_role;

-- Привязка: откуда пришли и почему под подозрением.
ALTER TABLE public.referrals ADD COLUMN IF NOT EXISTS ip_hash text NOT NULL DEFAULT '';
ALTER TABLE public.referrals ADD COLUMN IF NOT EXISTS device_hash text NOT NULL DEFAULT '';
ALTER TABLE public.referrals ADD COLUMN IF NOT EXISTS flag_reasons text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS referrals_ip ON public.referrals (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS referrals_device ON public.referrals (device_hash, created_at);

-- Журнал денег.
CREATE TABLE IF NOT EXISTS public.referral_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  entry_type text NOT NULL CHECK (entry_type IN ('accrual', 'reversal', 'approval')),
  referrer_user_id uuid NOT NULL,
  referred_user_id uuid NOT NULL,
  payment_id text CHECK (payment_id IS NULL OR char_length(payment_id) BETWEEN 1 AND 100),
  payment_amount numeric(12, 2) CHECK (payment_amount IS NULL OR payment_amount >= 0),
  currency text NOT NULL DEFAULT 'RUB' CHECK (currency ~ '^[A-Z]{3}$'),
  amount numeric(12, 2) NOT NULL,
  reward_percent integer CHECK (reward_percent IS NULL OR reward_percent BETWEEN 0 AND 100),
  hold_until timestamptz,
  flagged boolean NOT NULL DEFAULT false,
  flag_reasons text[] NOT NULL DEFAULT '{}',
  ref_entry_id uuid REFERENCES public.referral_ledger(id),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 300),
  is_test boolean NOT NULL DEFAULT false,
  CONSTRAINT referral_ledger_shape CHECK (
    (entry_type = 'accrual' AND payment_id IS NOT NULL AND amount >= 0 AND ref_entry_id IS NULL AND hold_until IS NOT NULL)
    OR (entry_type = 'reversal' AND ref_entry_id IS NOT NULL AND amount <= 0)
    OR (entry_type = 'approval' AND ref_entry_id IS NOT NULL AND amount = 0)
  ),
  CONSTRAINT referral_ledger_no_self CHECK (referrer_user_id <> referred_user_id)
);
-- Только первая оплата: одно начисление на приглашённого и одно на платёж.
CREATE UNIQUE INDEX IF NOT EXISTS referral_ledger_one_accrual_per_friend
  ON public.referral_ledger (referred_user_id) WHERE entry_type = 'accrual';
CREATE UNIQUE INDEX IF NOT EXISTS referral_ledger_one_accrual_per_payment
  ON public.referral_ledger (payment_id) WHERE entry_type = 'accrual';
CREATE UNIQUE INDEX IF NOT EXISTS referral_ledger_one_followup
  ON public.referral_ledger (ref_entry_id, entry_type) WHERE entry_type <> 'accrual';
CREATE INDEX IF NOT EXISTS referral_ledger_referrer ON public.referral_ledger (referrer_user_id, created_at);

-- Только добавление: запрет UPDATE/DELETE/TRUNCATE триггером (срабатывает для всех ролей).
CREATE OR REPLACE FUNCTION public.referral_ledger_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'referral ledger is append-only: % is not allowed', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
DROP TRIGGER IF EXISTS referral_ledger_no_change ON public.referral_ledger;
CREATE TRIGGER referral_ledger_no_change BEFORE UPDATE OR DELETE ON public.referral_ledger
  FOR EACH ROW EXECUTE FUNCTION public.referral_ledger_append_only();
DROP TRIGGER IF EXISTS referral_ledger_no_truncate ON public.referral_ledger;
CREATE TRIGGER referral_ledger_no_truncate BEFORE TRUNCATE ON public.referral_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION public.referral_ledger_append_only();
-- Старая таблица начислений тоже только на добавление.
DROP TRIGGER IF EXISTS referral_earnings_no_change ON public.referral_earnings;
CREATE TRIGGER referral_earnings_no_change BEFORE UPDATE OR DELETE ON public.referral_earnings
  FOR EACH ROW EXECUTE FUNCTION public.referral_ledger_append_only();

ALTER TABLE public.referral_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_ledger FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.referral_ledger TO service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON public.referral_earnings FROM anon, authenticated, service_role;
DROP POLICY IF EXISTS "Referrer reads own ledger" ON public.referral_ledger;
CREATE POLICY "Referrer reads own ledger" ON public.referral_ledger FOR SELECT TO authenticated
  USING (referrer_user_id = (SELECT auth.uid()));

-- Старый путь «с каждой оплаты» больше не нужен.
DROP FUNCTION IF EXISTS public.record_referral_earning(text, text, text, numeric, text);
-- Привязка теперь только через сервер (claim_referral_v2 с IP и устройством).
REVOKE ALL ON FUNCTION public.claim_referral(text) FROM PUBLIC, anon, authenticated;

-- Отпечаток пользователя (сервер пишет при открытии раздела и при привязке).
CREATE OR REPLACE FUNCTION public.referral_touch_fingerprint(p_uid uuid, p_ip_hash text, p_device_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_uid IS NULL THEN RETURN; END IF;
  INSERT INTO public.referral_fingerprints (user_id, ip_hash, device_hash)
  VALUES (p_uid, left(coalesce(p_ip_hash, ''), 128), left(coalesce(p_device_hash, ''), 128))
  ON CONFLICT (user_id, ip_hash, device_hash) DO UPDATE SET seen_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.referral_touch_fingerprint(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_touch_fingerprint(uuid, text, text) TO service_role;

-- Привязка нового аккаунта к коду с лимитами от накруток.
CREATE OR REPLACE FUNCTION public.claim_referral_v2(
  p_uid uuid, p_code text, p_ip_hash text, p_device_hash text,
  p_max_age_days integer, p_max_per_ip integer, p_max_per_device integer, p_max_per_referrer integer
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_email text;
  v_created timestamptz;
  v_ref_uid uuid;
  v_ref_email text;
  v_ip text := left(coalesce(p_ip_hash, ''), 128);
  v_dev text := left(coalesce(p_device_hash, ''), 128);
  v_flags text[] := '{}';
BEGIN
  IF p_uid IS NULL THEN RETURN 'unauthorized'; END IF;
  IF p_code IS NULL OR lower(p_code) !~ '^[a-z0-9]{4,32}$' THEN RETURN 'bad_code'; END IF;
  IF EXISTS (SELECT 1 FROM public.referrals WHERE referred_user_id = p_uid) THEN RETURN 'already'; END IF;
  SELECT lower(email), created_at INTO v_email, v_created FROM auth.users WHERE id = p_uid;
  IF v_email IS NULL THEN RETURN 'unauthorized'; END IF;
  IF v_created < now() - make_interval(days => p_max_age_days) THEN RETURN 'too_old'; END IF;
  SELECT r.user_id INTO v_ref_uid FROM public.referrers r WHERE r.code = lower(p_code) AND r.enabled;
  IF v_ref_uid IS NULL THEN RETURN 'unknown_code'; END IF;
  SELECT lower(email) INTO v_ref_email FROM auth.users WHERE id = v_ref_uid;
  IF v_ref_uid = p_uid OR public.referral_norm_email(v_ref_email) = public.referral_norm_email(v_email) THEN
    RETURN 'self';
  END IF;
  -- Сам блогер со второго аккаунта на том же устройстве - не привязываем.
  IF v_dev <> '' AND EXISTS (SELECT 1 FROM public.referral_fingerprints f WHERE f.user_id = v_ref_uid AND f.device_hash = v_dev) THEN
    RETURN 'self_device';
  END IF;
  IF v_ip <> '' AND (SELECT count(*) FROM public.referrals x WHERE x.ip_hash = v_ip AND x.created_at > now() - interval '1 day') >= p_max_per_ip THEN
    RETURN 'ip_limit';
  END IF;
  IF v_dev <> '' AND (SELECT count(*) FROM public.referrals x WHERE x.device_hash = v_dev AND x.created_at > now() - interval '1 day') >= p_max_per_device THEN
    RETURN 'device_limit';
  END IF;
  IF (SELECT count(*) FROM public.referrals x WHERE x.referrer_user_id = v_ref_uid AND x.created_at > now() - interval '1 day') >= p_max_per_referrer THEN
    RETURN 'referrer_limit';
  END IF;
  IF v_ip <> '' AND EXISTS (SELECT 1 FROM public.referral_fingerprints f WHERE f.user_id = v_ref_uid AND f.ip_hash = v_ip) THEN
    v_flags := array_append(v_flags, 'same_ip');
  END IF;
  IF split_part(v_email, '@', 2) = split_part(v_ref_email, '@', 2) AND NOT public.referral_public_domain(split_part(v_email, '@', 2)) THEN
    v_flags := array_append(v_flags, 'same_domain');
  END IF;
  INSERT INTO public.referrals (referred_user_id, referrer_user_id, code, ip_hash, device_hash, flag_reasons)
  VALUES (p_uid, v_ref_uid, lower(p_code), v_ip, v_dev, v_flags)
  ON CONFLICT (referred_user_id) DO NOTHING;
  PERFORM public.referral_touch_fingerprint(p_uid, v_ip, v_dev);
  RETURN 'claimed';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_referral_v2(uuid, text, text, text, integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_referral_v2(uuid, text, text, text, integer, integer, integer, integer) TO service_role;

-- Начисление с первой оплаты. Вызывает только сервер после проверенного вебхука оплаты.
CREATE OR REPLACE FUNCTION public.record_referral_first_payment(
  p_email text, p_payment_id text, p_event_type text, p_amount numeric, p_currency text, p_paid_at timestamptz,
  p_percent integer, p_min_amount numeric, p_hold_days integer, p_payment_window_days integer,
  p_max_day integer, p_max_month integer, p_is_test boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_ref record;
  v_ref_email text;
  v_flags text[];
  v_day integer;
  v_month integer;
  v_count integer;
BEGIN
  IF p_payment_id IS NULL OR p_amount IS NULL OR p_amount < 0 OR p_currency !~ '^[A-Z]{3}$'
     OR p_percent NOT BETWEEN 0 AND 100 OR p_hold_days < 0 THEN
    RAISE EXCEPTION 'Invalid referral payment';
  END IF;
  -- Только первая покупка подписки: продления и доплаты не начисляются.
  IF p_event_type IS DISTINCT FROM 'payment.success' THEN RETURN 'not_first'; END IF;
  IF p_currency <> 'RUB' OR p_amount < p_min_amount THEN RETURN 'below_min'; END IF;
  SELECT id, lower(email) INTO v_uid, v_email FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_uid IS NULL THEN RETURN 'user_not_found'; END IF;
  SELECT * INTO v_ref FROM public.referrals WHERE referred_user_id = v_uid;
  IF v_ref IS NULL THEN RETURN 'not_referred'; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_ledger l WHERE l.payment_id = p_payment_id AND l.entry_type = 'accrual') THEN
    RETURN 'duplicate';
  END IF;
  IF EXISTS (SELECT 1 FROM public.referral_ledger l WHERE l.referred_user_id = v_uid AND l.entry_type = 'accrual') THEN
    RETURN 'not_first';
  END IF;
  -- Оплатил раньше, чем пришёл по ссылке, или слишком поздно - не первая оплата по ссылке.
  IF p_paid_at IS NOT NULL AND p_paid_at < v_ref.created_at - interval '5 minutes' THEN RETURN 'paid_before_referral'; END IF;
  IF coalesce(p_paid_at, now()) > v_ref.created_at + make_interval(days => p_payment_window_days) THEN RETURN 'expired'; END IF;
  SELECT lower(email) INTO v_ref_email FROM auth.users WHERE id = v_ref.referrer_user_id;
  -- Плательщик - сам блогер (та же почта с алиасом).
  IF v_ref.referrer_user_id = v_uid
     OR public.referral_norm_email(v_ref_email) = public.referral_norm_email(p_email) THEN
    RETURN 'self';
  END IF;
  v_flags := coalesce(v_ref.flag_reasons, '{}');
  SELECT count(*) FILTER (WHERE l.created_at > now() - interval '1 day'), count(*)
    INTO v_day, v_month
    FROM public.referral_ledger l
   WHERE l.referrer_user_id = v_ref.referrer_user_id AND l.entry_type = 'accrual'
     AND l.created_at > now() - interval '30 days';
  IF v_day >= p_max_day THEN v_flags := array_append(v_flags, 'daily_cap'); END IF;
  IF v_month >= p_max_month THEN v_flags := array_append(v_flags, 'monthly_cap'); END IF;
  INSERT INTO public.referral_ledger
    (entry_type, referrer_user_id, referred_user_id, payment_id, payment_amount, currency, amount,
     reward_percent, hold_until, flagged, flag_reasons, is_test)
  VALUES ('accrual', v_ref.referrer_user_id, v_uid, p_payment_id, round(p_amount, 2), p_currency,
          round(round(p_amount, 2) * p_percent / 100.0, 2), p_percent,
          now() + make_interval(days => p_hold_days), cardinality(v_flags) > 0, v_flags, coalesce(p_is_test, false))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate'; END IF;
  RETURN CASE WHEN cardinality(v_flags) > 0 THEN 'recorded_review' ELSE 'recorded' END;
END;
$$;
REVOKE ALL ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) TO service_role;

-- Отмена начисления новой строкой (возврат оплаты, накрутка, тест). Только сервер/админ.
CREATE OR REPLACE FUNCTION public.reverse_referral_accrual(p_payment_id text, p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_acc public.referral_ledger; v_count integer;
BEGIN
  SELECT * INTO v_acc FROM public.referral_ledger WHERE payment_id = p_payment_id AND entry_type = 'accrual';
  IF v_acc.id IS NULL THEN RETURN 'not_found'; END IF;
  INSERT INTO public.referral_ledger (entry_type, referrer_user_id, referred_user_id, payment_id, currency, amount, ref_entry_id, reason, is_test)
  VALUES ('reversal', v_acc.referrer_user_id, v_acc.referred_user_id, v_acc.payment_id, v_acc.currency, -v_acc.amount, v_acc.id,
          left(coalesce(p_reason, 'reversal'), 300), v_acc.is_test)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN CASE WHEN v_count = 0 THEN 'already' ELSE 'reversed' END;
END;
$$;
REVOKE ALL ON FUNCTION public.reverse_referral_accrual(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_referral_accrual(text, text) TO service_role;

-- Ручное подтверждение начисления, ушедшего на проверку.
CREATE OR REPLACE FUNCTION public.approve_referral_accrual(p_payment_id text, p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_acc public.referral_ledger; v_count integer;
BEGIN
  SELECT * INTO v_acc FROM public.referral_ledger WHERE payment_id = p_payment_id AND entry_type = 'accrual';
  IF v_acc.id IS NULL THEN RETURN 'not_found'; END IF;
  IF NOT v_acc.flagged THEN RETURN 'not_flagged'; END IF;
  INSERT INTO public.referral_ledger (entry_type, referrer_user_id, referred_user_id, payment_id, currency, amount, ref_entry_id, reason, is_test)
  VALUES ('approval', v_acc.referrer_user_id, v_acc.referred_user_id, v_acc.payment_id, v_acc.currency, 0, v_acc.id,
          left(coalesce(p_reason, 'approved'), 300), v_acc.is_test)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN CASE WHEN v_count = 0 THEN 'already' ELSE 'approved' END;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_referral_accrual(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_referral_accrual(text, text) TO service_role;

-- Статус начисления: hold (удержание), available, review (на проверке), reversed.
CREATE OR REPLACE VIEW public.referral_accrual_status WITH (security_invoker = true) AS
  SELECT a.id, a.created_at, a.referrer_user_id, a.referred_user_id, a.payment_id, a.payment_amount, a.currency,
         a.amount, a.hold_until, a.flagged, a.flag_reasons, a.is_test,
         CASE WHEN r.id IS NOT NULL THEN 'reversed'
              WHEN a.flagged AND p.id IS NULL THEN 'review'
              WHEN a.hold_until > now() THEN 'hold'
              ELSE 'available' END AS status
    FROM public.referral_ledger a
    LEFT JOIN public.referral_ledger r ON r.ref_entry_id = a.id AND r.entry_type = 'reversal'
    LEFT JOIN public.referral_ledger p ON p.ref_entry_id = a.id AND p.entry_type = 'approval'
   WHERE a.entry_type = 'accrual';
REVOKE ALL ON public.referral_accrual_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.referral_accrual_status TO service_role;

-- Сводка для раздела «Пригласи друга» (вызывает сервер с uid вошедшего).
DROP FUNCTION IF EXISTS public.referral_summary_v2(uuid);
CREATE FUNCTION public.referral_summary_v2(p_uid uuid)
RETURNS TABLE (code text, clicks bigint, invited bigint, paid bigint, hold numeric, available numeric,
               review numeric, earned numeric, reversed numeric, reward_percent integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_uid IS NULL THEN RETURN; END IF;
  PERFORM public.ensure_referrer(p_uid);
  RETURN QUERY
  WITH s AS (SELECT * FROM public.referral_accrual_status x WHERE x.referrer_user_id = p_uid)
  SELECT r.code, r.clicks,
    (SELECT count(*) FROM public.referrals x WHERE x.referrer_user_id = p_uid),
    (SELECT count(*) FROM s WHERE s.status <> 'reversed'),
    COALESCE((SELECT sum(s.amount) FROM s WHERE s.status = 'hold'), 0),
    COALESCE((SELECT sum(s.amount) FROM s WHERE s.status = 'available'), 0),
    COALESCE((SELECT sum(s.amount) FROM s WHERE s.status = 'review'), 0),
    COALESCE((SELECT sum(s.amount) FROM s WHERE s.status IN ('hold', 'available')), 0),
    COALESCE((SELECT sum(s.amount) FROM s WHERE s.status = 'reversed'), 0),
    r.reward_percent
  FROM public.referrers r WHERE r.user_id = p_uid AND r.enabled;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_summary_v2(uuid) TO service_role;

-- Журнал начислений блогера: почта друга маской, статус, дата окончания удержания.
DROP FUNCTION IF EXISTS public.referral_history_v2(uuid);
CREATE FUNCTION public.referral_history_v2(p_uid uuid)
RETURNS TABLE (created_at timestamptz, amount numeric, payment_amount numeric, currency text, status text,
               hold_until timestamptz, friend text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.created_at, s.amount, s.payment_amount, s.currency, s.status, s.hold_until,
         CASE WHEN u.email IS NULL OR position('@' IN u.email) = 0 THEN '***'
              ELSE left(split_part(lower(u.email), '@', 1), 2) || '***@' || split_part(lower(u.email), '@', 2)
         END
    FROM public.referral_accrual_status s
    LEFT JOIN auth.users u ON u.id = s.referred_user_id
   WHERE s.referrer_user_id = p_uid
   ORDER BY s.created_at DESC
   LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.referral_history_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_history_v2(uuid) TO service_role;

-- Переход по ссылке: уникально на IP и код за сутки, не больше p_max_per_hour с одного IP.
CREATE OR REPLACE FUNCTION public.track_referral_click_v2(p_code text, p_ip_hash text, p_max_per_hour integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer; v_ip text := left(coalesce(p_ip_hash, ''), 128);
BEGIN
  IF p_code IS NULL OR lower(p_code) !~ '^[a-z0-9]{4,32}$' THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.referrers WHERE code = lower(p_code) AND enabled) THEN RETURN false; END IF;
  IF v_ip <> '' THEN
    IF (SELECT count(*) FROM public.referral_click_log c WHERE c.ip_hash = v_ip AND c.created_at > now() - interval '1 hour') >= p_max_per_hour THEN
      RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM public.referral_click_log c WHERE c.ip_hash = v_ip AND c.code = lower(p_code) AND c.created_at > now() - interval '1 day') THEN
      RETURN false;
    END IF;
    INSERT INTO public.referral_click_log (code, ip_hash) VALUES (lower(p_code), v_ip);
  END IF;
  UPDATE public.referrers SET clicks = clicks + 1 WHERE code = lower(p_code) AND enabled;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.track_referral_click_v2(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_referral_click_v2(text, text, integer) TO service_role;
