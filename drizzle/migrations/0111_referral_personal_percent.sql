-- Персональная реферальная ставка блогера (0111).
--
-- Общее правило не меняется: 20% с первой оплаты подписки приглашённого (порог передаёт
-- сервер из referral-config.ts). Если у блогера задана referrers.reward_percent_override,
-- начисление с первой оплаты подписки его приглашённых считается по этой ставке.
-- Продления, доплаты и пакеты кредитов по-прежнему не начисляются.
-- Раздел «Пригласи друга» показывает блогеру его персональную ставку.
--
-- Идемпотентна.

ALTER TABLE public.referrers ADD COLUMN IF NOT EXISTS reward_percent_override integer;
ALTER TABLE public.referrers DROP CONSTRAINT IF EXISTS referrers_reward_percent_override_range;
ALTER TABLE public.referrers ADD CONSTRAINT referrers_reward_percent_override_range
  CHECK (reward_percent_override IS NULL OR reward_percent_override BETWEEN 0 AND 100);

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
  v_percent integer := p_percent;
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
  -- Персональная ставка блогера (0111): если задана, берём её вместо общей p_percent.
  SELECT coalesce(r.reward_percent_override, p_percent) INTO v_percent
    FROM public.referrers r WHERE r.user_id = v_ref.referrer_user_id;
  IF v_percent IS NULL OR v_percent NOT BETWEEN 0 AND 100 THEN v_percent := p_percent; END IF;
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
          round(round(p_amount, 2) * v_percent / 100.0, 2), v_percent,
          now() + make_interval(days => p_hold_days), cardinality(v_flags) > 0, v_flags, coalesce(p_is_test, false))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate'; END IF;
  RETURN CASE WHEN cardinality(v_flags) > 0 THEN 'recorded_review' ELSE 'recorded' END;
END;
$$;
REVOKE ALL ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.referral_summary_v2(p_uid uuid)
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
    coalesce(r.reward_percent_override, r.reward_percent)
  FROM public.referrers r WHERE r.user_id = p_uid AND r.enabled;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_summary_v2(uuid) TO service_role;

-- Персональная ставка 30% для партнёра (по решению владельца, 25.12.2026).
-- Строки ссылки может ещё не быть (создаётся при первом открытии раздела) - тогда заводим её.
INSERT INTO public.referrers (email, user_id, reward_percent_override)
SELECT lower(trim(u.email)), u.id, 30
  FROM auth.users u
 WHERE lower(trim(u.email)) = 'ivan.shikarniy@yandex.ru'
ON CONFLICT (email) DO UPDATE
  SET reward_percent_override = 30,
      user_id = coalesce(public.referrers.user_id, EXCLUDED.user_id);
