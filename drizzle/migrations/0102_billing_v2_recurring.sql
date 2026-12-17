-- Separate, off gate. No existing invoice/merchant/upgrade/Webhook is modified.
ALTER TABLE public.billing_v2_switch ADD COLUMN recurring_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.billing_v2_renewal_inbox (
  provider text NOT NULL,
  payment_id text NOT NULL,
  invoice_ref text NOT NULL CHECK (length(invoice_ref) BETWEEN 1 AND 200 AND invoice_ref=btrim(invoice_ref)),
  recurring_contract_id text NOT NULL,
  period_start_ms bigint NOT NULL,
  intent_id uuid NOT NULL UNIQUE REFERENCES public.billing_v2_intents(id) ON DELETE CASCADE,
  paid_at_ms bigint NOT NULL CHECK (paid_at_ms >= 0),
  PRIMARY KEY (provider, payment_id),
  UNIQUE (provider, invoice_ref),
  UNIQUE (provider, recurring_contract_id, period_start_ms)
);
CREATE TABLE public.billing_v2_contract_cancellation (
  user_id uuid NOT NULL REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  provider text NOT NULL,
  recurring_contract_id text NOT NULL,
  cancelled_at_ms bigint NOT NULL CHECK (cancelled_at_ms >= 0),
  paid_through_ms bigint NOT NULL CHECK (paid_through_ms > 0),
  PRIMARY KEY (provider,recurring_contract_id)
);
ALTER TABLE public.billing_v2_renewal_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_contract_cancellation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_v2_renewal_inbox, public.billing_v2_contract_cancellation
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.billing_v2_renewal_inbox, public.billing_v2_contract_cancellation TO service_role;

CREATE FUNCTION public.billing_v2_recurring_legacy(p_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id
      AND (subscription_status <> 'demo' OR subscription_expires_at IS NOT NULL
        OR lava_contract_id IS NOT NULL OR lava_event_at IS NOT NULL)
  )
$$;
REVOKE ALL ON FUNCTION public.billing_v2_recurring_legacy(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Read only already-persisted verified deposits. This is safe without a
-- browser session, upstream webhook or provider credential. No scheduler is installed.
CREATE FUNCTION public.finalize_billing_v2_renewal(p_provider text, p_contract text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_deposit public.billing_v2_renewal_inbox%ROWTYPE;
  v_intent public.billing_v2_intents%ROWTYPE;
  v_cancellation public.billing_v2_contract_cancellation%ROWTYPE;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT enabled AND recurring_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  SELECT * INTO v_account FROM public.billing_v2_accounts
    WHERE provider=p_provider AND recurring_contract_id=p_contract FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF public.billing_v2_recurring_legacy(v_account.user_id) THEN RETURN 'legacy'; END IF;
  SELECT * INTO v_deposit FROM public.billing_v2_renewal_inbox
    WHERE provider=p_provider AND recurring_contract_id=p_contract
      AND period_start_ms=v_account.period_end_ms;
  IF NOT FOUND THEN RETURN 'no_pending'; END IF;
  SELECT * INTO v_intent FROM public.billing_v2_intents WHERE id=v_deposit.intent_id;
  IF v_intent.user_id IS DISTINCT FROM v_account.user_id
    OR v_intent.expected_version IS DISTINCT FROM v_account.version THEN RETURN 'conflict'; END IF;
  IF v_now < v_intent.period_start_ms THEN RETURN 'pending'; END IF;
  IF v_now >= v_intent.period_end_ms THEN RETURN 'stale'; END IF;
  SELECT * INTO v_cancellation FROM public.billing_v2_contract_cancellation
    WHERE provider=p_provider AND recurring_contract_id=p_contract;
  IF FOUND AND (v_intent.period_end_ms>v_cancellation.paid_through_ms
      OR v_deposit.paid_at_ms>v_cancellation.cancelled_at_ms) THEN RETURN 'conflict'; END IF;

  -- Reuse the pre-existing unique receipt and atomic monthly package replacement.
  RETURN public.apply_billing_v2_verified_invoice(
    v_intent.id,v_intent.provider,v_deposit.payment_id,v_intent.provider_order_id,
    v_intent.user_id,v_intent.offer_id,v_intent.expected_contract_id,v_intent.amount_kopecks,
    v_intent.currency,v_intent.period_start_ms,v_intent.period_end_ms,v_deposit.paid_at_ms
  );
END;
$$;

CREATE FUNCTION public.record_billing_v2_verified_renewal(
  p_provider text, p_contract text, p_payment_id text, p_offer_id text,
  p_amount integer, p_currency text, p_start bigint, p_end bigint, p_paid_at bigint, p_invoice_ref text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_deposit public.billing_v2_renewal_inbox%ROWTYPE;
  v_intent public.billing_v2_intents%ROWTYPE;
  v_initial public.billing_v2_receipts%ROWTYPE;
  v_cancellation public.billing_v2_contract_cancellation%ROWTYPE;
  v_id uuid;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT enabled AND recurring_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_provider IS NULL OR p_provider !~ '^sandbox-[a-z0-9-]{1,32}$'
    OR p_contract IS NULL OR length(p_contract) NOT BETWEEN 1 AND 200
    OR p_payment_id IS NULL OR length(p_payment_id) NOT BETWEEN 1 AND 200 OR btrim(p_payment_id)<>p_payment_id
    OR p_invoice_ref IS NULL OR length(p_invoice_ref) NOT BETWEEN 1 AND 200 OR btrim(p_invoice_ref)<>p_invoice_ref
    OR p_currency IS DISTINCT FROM 'RUB' OR p_start IS NULL OR p_end IS NULL OR p_paid_at IS NULL
    OR p_start < 0 OR p_end <= p_start OR p_paid_at < 0 OR p_paid_at >= p_end OR p_paid_at > v_now
  THEN RETURN 'mismatch'; END IF;

  SELECT * INTO v_account FROM public.billing_v2_accounts
    WHERE provider=p_provider AND recurring_contract_id=p_contract FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF public.billing_v2_recurring_legacy(v_account.user_id) THEN RETURN 'legacy'; END IF;

  SELECT * INTO v_deposit FROM public.billing_v2_renewal_inbox WHERE provider=p_provider AND payment_id=p_payment_id;
  IF FOUND THEN
    SELECT * INTO v_intent FROM public.billing_v2_intents WHERE id=v_deposit.intent_id;
    IF v_deposit.invoice_ref IS DISTINCT FROM p_invoice_ref
      OR v_deposit.recurring_contract_id IS DISTINCT FROM p_contract
      OR v_intent.offer_id IS DISTINCT FROM p_offer_id OR v_intent.amount_kopecks IS DISTINCT FROM p_amount
      OR v_intent.period_start_ms IS DISTINCT FROM p_start OR v_intent.period_end_ms IS DISTINCT FROM p_end
      OR v_deposit.paid_at_ms IS DISTINCT FROM p_paid_at THEN RETURN 'conflict'; END IF;
    IF EXISTS (SELECT 1 FROM public.billing_v2_receipts WHERE intent_id=v_intent.id) THEN RETURN 'duplicate'; END IF;
    RETURN public.finalize_billing_v2_renewal(p_provider,p_contract);
  END IF;
  IF EXISTS (SELECT 1 FROM public.billing_v2_receipts WHERE provider=p_provider AND payment_id=p_payment_id)
    THEN RETURN 'conflict'; END IF;

  SELECT r.* INTO v_initial FROM public.billing_v2_receipts r JOIN public.billing_v2_intents i ON i.id=r.intent_id
    WHERE r.user_id=v_account.user_id AND r.provider=p_provider AND r.recurring_contract_id=p_contract
      AND i.kind='start' AND i.target_plan=v_account.plan ORDER BY r.applied_version LIMIT 1;
  IF NOT FOUND OR p_offer_id IS DISTINCT FROM v_initial.offer_id
    OR p_amount IS DISTINCT FROM v_initial.amount_kopecks
    OR p_amount IS DISTINCT FROM (CASE v_account.plan WHEN 'basic' THEN 169000 WHEN 'full' THEN 499000 END)
  THEN RETURN 'mismatch'; END IF;
  IF p_start < v_account.period_end_ms OR p_end <= v_now THEN RETURN 'stale'; END IF;
  IF p_start > v_account.period_end_ms THEN RETURN 'out_of_order'; END IF;
  IF p_paid_at < v_account.period_start_ms OR v_account.version < 1 OR v_account.version > 1200
  THEN RETURN 'mismatch'; END IF;

  -- Provider supplies both boundaries. LavaTop §5.22 duration is only a guard,
  -- not an inference of paid-through from a calendar month or checkout time.
  IF p_end - p_start <> 2592000000 THEN RETURN 'mismatch'; END IF;

  SELECT * INTO v_cancellation FROM public.billing_v2_contract_cancellation
    WHERE provider=p_provider AND recurring_contract_id=p_contract;
  IF FOUND AND (p_end > v_cancellation.paid_through_ms OR p_paid_at>v_cancellation.cancelled_at_ms)
    THEN RETURN 'conflict'; END IF;
  IF EXISTS (SELECT 1 FROM public.billing_v2_renewal_inbox
    WHERE provider=p_provider AND recurring_contract_id=p_contract AND period_start_ms=p_start)
    THEN RETURN 'conflict'; END IF;

  BEGIN
    v_id := gen_random_uuid();
    INSERT INTO public.billing_v2_intents (
      id,user_id,expected_version,kind,provider,provider_order_id,offer_id,expected_contract_id,
      target_plan,amount_kopecks,currency,period_start_ms,period_end_ms,paid_from_ms,paid_until_ms
    ) VALUES (
      v_id,v_account.user_id,v_account.version,'renewal',p_provider,v_id::text,p_offer_id,p_contract,
      v_account.plan,p_amount,p_currency,p_start,p_end,v_account.period_start_ms,p_end
    );
    INSERT INTO public.billing_v2_renewal_inbox
      (provider,payment_id,invoice_ref,recurring_contract_id,period_start_ms,intent_id,paid_at_ms)
    VALUES (p_provider,p_payment_id,p_invoice_ref,p_contract,p_start,v_id,p_paid_at);
  EXCEPTION WHEN unique_violation THEN RETURN 'conflict';
  END;
  RETURN public.finalize_billing_v2_renewal(p_provider,p_contract);
END;
$$;

CREATE FUNCTION public.record_billing_v2_verified_cancellation(
  p_provider text,p_contract text,p_cancelled_at bigint,p_paid_through bigint
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_existing public.billing_v2_contract_cancellation%ROWTYPE;
  v_known_end bigint;
  v_latest_paid bigint;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT enabled AND recurring_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_provider IS NULL OR p_provider !~ '^sandbox-[a-z0-9-]{1,32}$'
    OR p_contract IS NULL OR length(p_contract) NOT BETWEEN 1 AND 200
    OR p_cancelled_at IS NULL OR p_cancelled_at < 0 OR p_cancelled_at > v_now
    OR p_paid_through IS NULL OR p_paid_through <= 0 THEN RETURN 'mismatch'; END IF;
  SELECT * INTO v_account FROM public.billing_v2_accounts
    WHERE provider=p_provider AND recurring_contract_id=p_contract FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF public.billing_v2_recurring_legacy(v_account.user_id) THEN RETURN 'legacy'; END IF;
  SELECT * INTO v_existing FROM public.billing_v2_contract_cancellation
    WHERE provider=p_provider AND recurring_contract_id=p_contract;
  IF FOUND THEN
    IF v_existing.cancelled_at_ms=p_cancelled_at AND v_existing.paid_through_ms=p_paid_through
      THEN RETURN 'duplicate'; END IF;
    IF p_cancelled_at<=v_existing.cancelled_at_ms THEN RETURN 'stale'; END IF;
    RETURN 'conflict'; -- reactivation/resubscription not supported
  END IF;

  SELECT i.period_end_ms,d.paid_at_ms INTO v_known_end,v_latest_paid
    FROM public.billing_v2_renewal_inbox d JOIN public.billing_v2_intents i ON i.id=d.intent_id
    WHERE d.provider=p_provider AND d.recurring_contract_id=p_contract
      AND d.period_start_ms=v_account.period_end_ms;
  IF NOT FOUND THEN
    v_known_end := v_account.period_end_ms;
    SELECT max(paid_at_ms) INTO v_latest_paid FROM public.billing_v2_receipts
      WHERE provider=p_provider AND recurring_contract_id=p_contract AND user_id=v_account.user_id;
  END IF;
  IF v_latest_paid IS NULL THEN RETURN 'mismatch'; END IF;
  IF p_paid_through < v_known_end OR p_cancelled_at < v_latest_paid THEN RETURN 'stale'; END IF;
  IF p_paid_through > v_known_end THEN RETURN 'out_of_order'; END IF;
  INSERT INTO public.billing_v2_contract_cancellation
    (user_id,provider,recurring_contract_id,cancelled_at_ms,paid_through_ms)
  VALUES (v_account.user_id,p_provider,p_contract,p_cancelled_at,p_paid_through);
  RETURN 'cancelled';
END;
$$;

-- An expired credit grant can remain in storage for audit, but cannot show up
-- as usable credits. Reading cannot grant credits or advance an overdue term.
CREATE FUNCTION public.get_billing_v2_recurring_access(p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_enabled boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
  v_ending boolean;
BEGIN
  SELECT enabled AND recurring_enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton;
  IF v_enabled IS DISTINCT FROM true THEN RETURN jsonb_build_object('state','disabled'); END IF;
  IF public.billing_v2_recurring_legacy(p_user_id) THEN RETURN jsonb_build_object('state','legacy'); END IF;
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id=p_user_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','legacy'); END IF;
  IF v_account.plan='free' OR v_now < v_account.period_start_ms
    THEN RETURN jsonb_build_object('state','free','plan','free','credits',0); END IF;
  IF v_now>=v_account.period_end_ms THEN
    RETURN jsonb_build_object('state','expired','plan','free','credits',0,'expiresAtMs',v_account.period_end_ms);
  END IF;
  SELECT EXISTS (SELECT 1 FROM public.billing_v2_contract_cancellation c
    WHERE c.user_id=p_user_id AND c.provider=v_account.provider
      AND c.recurring_contract_id=v_account.recurring_contract_id) INTO v_ending;
  RETURN jsonb_build_object('state',CASE WHEN v_ending THEN 'ending' ELSE 'active' END,
    'plan',v_account.plan,'credits',v_account.credit_balance,'expiresAtMs',v_account.period_end_ms);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_billing_v2_renewal(text,text),
  public.record_billing_v2_verified_renewal(text,text,text,text,integer,text,bigint,bigint,bigint,text),
  public.record_billing_v2_verified_cancellation(text,text,bigint,bigint),
  public.get_billing_v2_recurring_access(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finalize_billing_v2_renewal(text,text),
  public.record_billing_v2_verified_renewal(text,text,text,text,integer,text,bigint,bigint,bigint,text),
  public.record_billing_v2_verified_cancellation(text,text,bigint,bigint),
  public.get_billing_v2_recurring_access(uuid) TO service_role;
