-- Раздел «Пригласи друга»: отдаём клиенту персональный флаг продлений и признак продления в истории (0113).
--
-- referral_summary_v2 + reward_recurring (referrers.reward_recurring): по нему раздел показывает
-- условия с продлениями только блогеру, у которого включены начисления с продлений.
-- referral_history_v2 + is_recurring (referral_ledger.is_recurring): подпись «Продление подписки».
-- Начисления не меняются. Идемпотентна.

DROP FUNCTION IF EXISTS public.referral_summary_v2(uuid);
CREATE FUNCTION public.referral_summary_v2(p_uid uuid)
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
    coalesce(r.reward_recurring, false)
  FROM public.referrers r WHERE r.user_id = p_uid AND r.enabled;
END;
$$;
REVOKE ALL ON FUNCTION public.referral_summary_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_summary_v2(uuid) TO service_role;

DROP FUNCTION IF EXISTS public.referral_history_v2(uuid);
CREATE FUNCTION public.referral_history_v2(p_uid uuid)
RETURNS TABLE (created_at timestamptz, amount numeric, payment_amount numeric, currency text, status text,
               hold_until timestamptz, friend text, is_recurring boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.created_at, s.amount, s.payment_amount, s.currency, s.status, s.hold_until,
         CASE WHEN u.email IS NULL OR position('@' IN u.email) = 0 THEN '***'
              ELSE left(split_part(lower(u.email), '@', 1), 2) || '***@' || split_part(lower(u.email), '@', 2)
         END,
         coalesce(l.is_recurring, false)
    FROM public.referral_accrual_status s
    LEFT JOIN public.referral_ledger l ON l.id = s.id
    LEFT JOIN auth.users u ON u.id = s.referred_user_id
   WHERE s.referrer_user_id = p_uid
   ORDER BY s.created_at DESC
   LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.referral_history_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_history_v2(uuid) TO service_role;
