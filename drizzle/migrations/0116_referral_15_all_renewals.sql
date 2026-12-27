-- Реферальная программа: 15% всем и начисления с продлений подписки для всех (0116).
--
-- По решению владельца 28.12.2026:
-- - базовая ставка обычного блогера - 15% (вместо 20%): referrers.reward_percent по умолчанию 15,
--   существующие строки с прежним общим значением 20 переводятся на 15. Сервер передаёт 15
--   из referral-config.ts (p_percent);
-- - продление подписки приглашённого начисляется каждому блогеру, а не только с флагом
--   reward_recurring; окно первой оплаты (90 дней) на продления не распространяется;
-- - персональные ставки (referrers.reward_percent_override, например 30% у партнёра) не трогаем;
-- - уже записанные начисления в referral_ledger не пересчитываем;
-- - докупки пакетов кредитов и доплаты за аккаунты по-прежнему не начисляются (их отсекает вебхук).
-- Холд 14 дней, отмена при возврате и одно начисление на платёж - как раньше.
--
-- Идемпотентна.

ALTER TABLE public.referrers ALTER COLUMN reward_percent SET DEFAULT 15;
ALTER TABLE public.referrers ALTER COLUMN reward_recurring SET DEFAULT true;

-- Прежняя общая ставка 20 в строках блогеров -> 15. Персональные ставки лежат в reward_percent_override.
UPDATE public.referrers SET reward_percent = 15 WHERE reward_percent = 20;

-- Продления теперь общее правило: флаг включён у всех.
UPDATE public.referrers SET reward_recurring = true WHERE NOT reward_recurring;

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
  v_recurring boolean := false;
  v_reward_recurring boolean := false;
BEGIN
  IF p_payment_id IS NULL OR p_amount IS NULL OR p_amount < 0 OR p_currency !~ '^[A-Z]{3}$'
     OR p_percent NOT BETWEEN 0 AND 100 OR p_hold_days < 0 THEN
    RAISE EXCEPTION 'Invalid referral payment';
  END IF;
  -- Первая покупка подписки и каждое продление подписки (subscription.recurring.payment.success)
  -- начисляются всем блогерам (0116). Доплаты за аккаунты и пакеты кредитов до этой функции
  -- не доходят (их отсекает вебхук).
  IF p_event_type = 'subscription.recurring.payment.success' THEN
    v_recurring := true;
  ELSIF p_event_type IS DISTINCT FROM 'payment.success' THEN
    RETURN 'not_first';
  END IF;
  IF p_currency <> 'RUB' OR p_amount < p_min_amount THEN RETURN 'below_min'; END IF;
  SELECT id, lower(email) INTO v_uid, v_email FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_uid IS NULL THEN RETURN 'user_not_found'; END IF;
  SELECT * INTO v_ref FROM public.referrals WHERE referred_user_id = v_uid;
  IF v_ref IS NULL THEN RETURN 'not_referred'; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_ledger l WHERE l.payment_id = p_payment_id AND l.entry_type = 'accrual') THEN
    RETURN 'duplicate';
  END IF;
  -- Первая оплата - одна на приглашённого. Продления считаются отдельно, по одному на платёж.
  IF NOT v_recurring AND EXISTS (SELECT 1 FROM public.referral_ledger l WHERE l.referred_user_id = v_uid AND l.entry_type = 'accrual' AND NOT l.is_recurring) THEN
    RETURN 'not_first';
  END IF;
  -- Оплатил раньше, чем пришёл по ссылке, или слишком поздно - не первая оплата по ссылке.
  IF p_paid_at IS NOT NULL AND p_paid_at < v_ref.created_at - interval '5 minutes' THEN RETURN 'paid_before_referral'; END IF;
  -- Окно первой оплаты не ограничивает продления: они идут и позже.
  IF NOT v_recurring AND coalesce(p_paid_at, now()) > v_ref.created_at + make_interval(days => p_payment_window_days) THEN RETURN 'expired'; END IF;
  SELECT lower(email) INTO v_ref_email FROM auth.users WHERE id = v_ref.referrer_user_id;
  -- Персональная ставка блогера (0111): если задана, берём её вместо общей p_percent.
  SELECT coalesce(r.reward_percent_override, p_percent), coalesce(r.reward_recurring, false)
    INTO v_percent, v_reward_recurring
    FROM public.referrers r WHERE r.user_id = v_ref.referrer_user_id;
  -- С 0116 продление подписки начисляется всем блогерам, флаг reward_recurring больше не ограничивает.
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
     reward_percent, hold_until, flagged, flag_reasons, is_test, is_recurring)
  VALUES ('accrual', v_ref.referrer_user_id, v_uid, p_payment_id, round(p_amount, 2), p_currency,
          round(round(p_amount, 2) * v_percent / 100.0, 2), v_percent,
          now() + make_interval(days => p_hold_days), cardinality(v_flags) > 0, v_flags, coalesce(p_is_test, false), v_recurring)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate'; END IF;
  RETURN CASE WHEN cardinality(v_flags) > 0 THEN 'recorded_review' ELSE 'recorded' END;
END;
$$;
REVOKE ALL ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_first_payment(text, text, text, numeric, text, timestamptz, integer, numeric, integer, integer, integer, integer, boolean) TO service_role;

-- Сводка «Пригласи друга»: продления начисляются всем, поэтому reward_recurring = true.
CREATE OR REPLACE FUNCTION public.referral_summary_v2(p_uid uuid)
RETURNS TABLE (code text, clicks bigint, invited bigint, paid bigint, hold numeric, available numeric,
               review numeric, earned numeric, reversed numeric, reward_percent integer, reward_recurring boolean)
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
    coalesce(r.reward_percent_override, r.reward_percent),
    true
  FROM public.referrers r WHERE r.user_id = p_uid AND r.enabled;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_summary_v2(uuid) TO service_role;
