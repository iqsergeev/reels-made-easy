-- A sandbox checkout order is not a paid subscription period.
CREATE UNIQUE INDEX billing_v2_single_initial_intent
  ON public.billing_v2_intents (user_id)
  WHERE kind = 'start' AND expected_version = 0;

CREATE TABLE public.billing_v2_start_orders (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_order_id text NOT NULL,
  offer_id text NOT NULL,
  target_plan text NOT NULL CHECK (target_plan IN ('basic','full')),
  amount_kopecks integer NOT NULL CHECK (amount_kopecks = CASE target_plan WHEN 'basic' THEN 169000 ELSE 499000 END),
  currency text NOT NULL CHECK (currency = 'RUB'),
  checkout_created_ms bigint NOT NULL CHECK (checkout_created_ms >= 0),
  checkout_expires_ms bigint NOT NULL CHECK (checkout_expires_ms > checkout_created_ms),
  invoice_ref text CHECK (length(invoice_ref) BETWEEN 1 AND 200 AND invoice_ref = btrim(invoice_ref)),
  UNIQUE (provider,provider_order_id),
  UNIQUE (provider,invoice_ref)
);
ALTER TABLE public.billing_v2_start_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_v2_start_orders FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.billing_v2_start_orders TO service_role;

CREATE FUNCTION public.reserve_billing_v2_start(
  p_user_id uuid, p_intent_id uuid, p_provider text, p_offer_id text, p_target_plan text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
  v_profile public.profiles%ROWTYPE;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_order public.billing_v2_start_orders%ROWTYPE;
  v_enabled boolean;
BEGIN
  SELECT enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN '"disabled"'::jsonb; END IF;
  IF p_user_id IS NULL OR p_intent_id IS NULL OR p_provider IS NULL
    OR p_provider !~ '^sandbox-[a-z0-9-]{1,32}$' OR p_offer_id IS NULL
    OR length(p_offer_id) NOT BETWEEN 1 AND 200 OR btrim(p_offer_id) <> p_offer_id
    OR p_target_plan IS NULL OR p_target_plan NOT IN ('basic', 'full')
  THEN RETURN '"invalid"'::jsonb; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id FOR SHARE;
  IF NOT FOUND THEN RETURN '"not_found"'::jsonb; END IF;
  IF v_profile.subscription_status <> 'demo' OR v_profile.lava_contract_id IS NOT NULL
    OR v_profile.lava_event_at IS NOT NULL OR v_profile.subscription_expires_at IS NOT NULL
  THEN RETURN '"legacy"'::jsonb; END IF;

  INSERT INTO public.billing_v2_accounts (user_id) VALUES (p_user_id) ON CONFLICT DO NOTHING;
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF v_account.version <> 0 OR v_account.plan <> 'free' THEN RETURN '"conflict"'::jsonb; END IF;
  -- Same order across retries. An expired order must be reconciled, not replaced blindly.
  SELECT * INTO v_order FROM public.billing_v2_start_orders WHERE user_id = p_user_id;
  IF FOUND THEN
    IF v_order.checkout_expires_ms <= v_now THEN RETURN '"expired"'::jsonb; END IF;
    IF v_order.provider <> p_provider OR v_order.offer_id <> p_offer_id
      OR v_order.target_plan <> p_target_plan THEN RETURN '"conflict"'::jsonb; END IF;
  ELSE
    INSERT INTO public.billing_v2_start_orders
      (id,user_id,provider,provider_order_id,offer_id,target_plan,amount_kopecks,currency,
        checkout_created_ms,checkout_expires_ms)
    VALUES (p_intent_id,p_user_id,p_provider,p_intent_id::text,p_offer_id,p_target_plan,
      CASE p_target_plan WHEN 'basic' THEN 169000 ELSE 499000 END,'RUB',v_now,v_now+1800000)
    RETURNING * INTO v_order;
  END IF;
  RETURN to_jsonb(v_order);
END;
$$;

CREATE FUNCTION public.bind_billing_v2_start_invoice(
  p_intent_id uuid,p_user_id uuid,p_provider text,p_offer_id text,p_invoice_ref text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_order public.billing_v2_start_orders%ROWTYPE;
BEGIN
  SELECT enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_invoice_ref IS NULL OR length(p_invoice_ref) NOT BETWEEN 1 AND 200
    OR p_invoice_ref <> btrim(p_invoice_ref) THEN RETURN 'mismatch'; END IF;
  SELECT * INTO v_order FROM public.billing_v2_start_orders WHERE id = p_intent_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_order.user_id IS DISTINCT FROM p_user_id OR v_order.provider IS DISTINCT FROM p_provider
    OR v_order.offer_id IS DISTINCT FROM p_offer_id THEN RETURN 'mismatch'; END IF;
  IF v_order.invoice_ref IS NOT NULL THEN
    RETURN CASE WHEN v_order.invoice_ref = p_invoice_ref THEN 'duplicate' ELSE 'conflict' END;
  END IF;
  BEGIN
    UPDATE public.billing_v2_start_orders SET invoice_ref = p_invoice_ref WHERE id = p_intent_id;
  EXCEPTION WHEN unique_violation THEN RETURN 'conflict';
  END;
  RETURN 'bound';
END;
$$;

CREATE FUNCTION public.record_billing_v2_verified_start_invoice(
  p_intent_id uuid,p_provider text,p_payment_id text,p_provider_order_id text,p_user_id uuid,
  p_offer_id text,p_recurring_contract_id text,p_amount_kopecks integer,p_currency text,
  p_period_start_ms bigint,p_period_end_ms bigint,p_paid_at_ms bigint,p_invoice_ref text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_order public.billing_v2_start_orders%ROWTYPE;
  v_result text;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_period_start_ms IS NULL OR p_period_end_ms IS NULL OR p_paid_at_ms IS NULL
    OR p_period_start_ms <> p_paid_at_ms OR p_period_start_ms < 0 OR p_period_end_ms <= p_period_start_ms
    OR p_period_end_ms - p_period_start_ms <> 2592000000 OR p_paid_at_ms > v_now
  THEN RETURN 'mismatch'; END IF;
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id) OR EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND (
      subscription_status <> 'demo' OR lava_contract_id IS NOT NULL
      OR subscription_expires_at IS NOT NULL OR lava_event_at IS NOT NULL)
  ) THEN RETURN 'legacy'; END IF;
  SELECT * INTO v_order FROM public.billing_v2_start_orders WHERE id = p_intent_id FOR SHARE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_order.invoice_ref IS NULL OR v_order.invoice_ref IS DISTINCT FROM p_invoice_ref
    OR v_order.provider_order_id IS DISTINCT FROM p_provider_order_id
    OR v_order.user_id IS DISTINCT FROM p_user_id OR v_order.provider IS DISTINCT FROM p_provider
    OR v_order.offer_id IS DISTINCT FROM p_offer_id OR v_order.currency IS DISTINCT FROM p_currency
    OR v_order.amount_kopecks IS DISTINCT FROM p_amount_kopecks
    OR p_paid_at_ms < v_order.checkout_created_ms OR p_paid_at_ms >= v_order.checkout_expires_ms
  THEN RETURN 'mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM public.billing_v2_intents WHERE id = p_intent_id) THEN
    RETURN public.apply_billing_v2_verified_invoice(
      p_intent_id,p_provider,p_payment_id,p_provider_order_id,p_user_id,p_offer_id,p_recurring_contract_id,
      p_amount_kopecks,p_currency,p_period_start_ms,p_period_end_ms,p_paid_at_ms);
  END IF;
  IF v_account.version <> 0 OR v_account.plan <> 'free' OR v_now >= p_period_end_ms THEN RETURN 'conflict'; END IF;

  -- Persist the paid provider interval and receipt in the same subtransaction.
  BEGIN
    INSERT INTO public.billing_v2_intents
      (id,user_id,expected_version,kind,provider,provider_order_id,offer_id,target_plan,amount_kopecks,
        currency,period_start_ms,period_end_ms,paid_from_ms,paid_until_ms)
    VALUES (v_order.id,v_order.user_id,0,'start',v_order.provider,v_order.provider_order_id,
      v_order.offer_id,v_order.target_plan,v_order.amount_kopecks,v_order.currency,
      p_period_start_ms,p_period_end_ms,p_paid_at_ms,v_order.checkout_expires_ms);
    v_result := public.apply_billing_v2_verified_invoice(
      p_intent_id,p_provider,p_payment_id,p_provider_order_id,p_user_id,p_offer_id,p_recurring_contract_id,
      p_amount_kopecks,p_currency,p_period_start_ms,p_period_end_ms,p_paid_at_ms);
    IF v_result <> 'applied' THEN RAISE EXCEPTION USING ERRCODE = 'P7501', MESSAGE = v_result; END IF;
  EXCEPTION WHEN SQLSTATE 'P7501' THEN GET STACKED DIAGNOSTICS v_result = MESSAGE_TEXT;
    WHEN unique_violation THEN v_result := 'conflict';
  END;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_billing_v2_start(uuid,uuid,text,text,text),
  public.bind_billing_v2_start_invoice(uuid,uuid,text,text,text),
  public.record_billing_v2_verified_start_invoice(uuid,text,text,text,uuid,text,text,integer,text,bigint,bigint,bigint,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_billing_v2_start(uuid,uuid,text,text,text),
  public.bind_billing_v2_start_invoice(uuid,uuid,text,text,text),
  public.record_billing_v2_verified_start_invoice(uuid,text,text,text,uuid,text,text,integer,text,bigint,bigint,bigint,text)
  TO service_role;
