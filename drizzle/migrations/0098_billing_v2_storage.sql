-- Isolated v2 billing. Tables are empty and the feature is off after migration.
-- Nothing routes here until an independently verified checkout/webhook is wired.
CREATE TABLE public.billing_v2_switch (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);

CREATE TABLE public.billing_v2_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'basic', 'full')),
  provider text,
  recurring_contract_id text,
  period_start_ms bigint,
  period_end_ms bigint,
  credit_grant integer NOT NULL DEFAULT 0 CHECK (credit_grant BETWEEN 0 AND 2500),
  credit_balance integer NOT NULL DEFAULT 0 CHECK (credit_balance BETWEEN 0 AND credit_grant),
  UNIQUE (provider, recurring_contract_id),
  CHECK (
    (plan = 'free' AND provider IS NULL AND recurring_contract_id IS NULL
      AND period_start_ms IS NULL AND period_end_ms IS NULL)
    OR
    (plan <> 'free' AND provider IS NOT NULL AND recurring_contract_id IS NOT NULL
      AND period_start_ms IS NOT NULL AND period_end_ms IS NOT NULL
      AND period_start_ms >= 0 AND period_end_ms > period_start_ms)
  ),
  CHECK (plan = 'full' OR credit_grant = 0)
);

CREATE TABLE public.billing_v2_intents (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  expected_version bigint NOT NULL CHECK (expected_version >= 0),
  kind text NOT NULL CHECK (kind IN ('start', 'renewal', 'upgrade')),
  provider text NOT NULL CHECK (length(btrim(provider)) BETWEEN 1 AND 40),
  provider_order_id text NOT NULL CHECK (length(btrim(provider_order_id)) BETWEEN 1 AND 200),
  offer_id text NOT NULL CHECK (length(btrim(offer_id)) BETWEEN 1 AND 200),
  expected_contract_id text CHECK (length(btrim(expected_contract_id)) BETWEEN 1 AND 200),
  target_plan text NOT NULL CHECK (target_plan IN ('basic', 'full')),
  amount_kopecks integer NOT NULL CHECK (amount_kopecks > 0),
  currency text NOT NULL CHECK (currency = 'RUB'),
  period_start_ms bigint NOT NULL CHECK (period_start_ms >= 0),
  period_end_ms bigint NOT NULL CHECK (period_end_ms > period_start_ms),
  paid_from_ms bigint NOT NULL CHECK (paid_from_ms >= 0),
  paid_until_ms bigint NOT NULL CHECK (paid_until_ms > paid_from_ms AND paid_until_ms <= period_end_ms),
  UNIQUE (provider, provider_order_id),
  CHECK (kind = 'start' OR expected_contract_id IS NOT NULL),
  CHECK (kind <> 'start' OR paid_from_ms >= period_start_ms),
  CHECK (
    (kind = 'upgrade' AND target_plan = 'full' AND paid_from_ms >= period_start_ms AND amount_kopecks =
      round(330000::numeric * (period_end_ms - paid_from_ms) / (period_end_ms - period_start_ms)))
    OR (kind <> 'upgrade' AND amount_kopecks = CASE target_plan WHEN 'basic' THEN 169000 ELSE 499000 END)
  )
);

-- No FK/cascade for the append-only receipt. No email, tokens or raw invoice data.
CREATE TABLE public.billing_v2_receipts (
  provider text NOT NULL,
  payment_id text NOT NULL,
  intent_id uuid NOT NULL UNIQUE,
  user_id uuid NOT NULL,
  offer_id text NOT NULL,
  recurring_contract_id text NOT NULL,
  amount_kopecks integer NOT NULL,
  currency text NOT NULL,
  paid_at_ms bigint NOT NULL,
  period_start_ms bigint NOT NULL,
  period_end_ms bigint NOT NULL,
  applied_version bigint NOT NULL,
  credit_grant integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, payment_id)
);

ALTER TABLE public.billing_v2_switch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_v2_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.billing_v2_switch, public.billing_v2_accounts,
  public.billing_v2_intents, public.billing_v2_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.billing_v2_switch, public.billing_v2_accounts,
  public.billing_v2_intents, public.billing_v2_receipts TO service_role;
-- A server can enroll an account with defaults and insert immutable checkout intents.
-- It cannot grant an entitlement, credits or a receipt by issuing a table write.
GRANT INSERT (user_id) ON public.billing_v2_accounts TO service_role;
GRANT INSERT ON public.billing_v2_intents TO service_role;

CREATE FUNCTION public.billing_v2_receipts_prevent_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'billing v2 receipts are append-only';
END;
$$;
REVOKE ALL ON FUNCTION public.billing_v2_receipts_prevent_change() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER billing_v2_receipts_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.billing_v2_receipts
FOR EACH STATEMENT EXECUTE FUNCTION public.billing_v2_receipts_prevent_change();

-- Internal only: a server verifier supplies durable provider facts, not raw webhook fields.
CREATE FUNCTION public.apply_billing_v2_verified_invoice(
  p_intent_id uuid,
  p_provider text,
  p_payment_id text,
  p_provider_order_id text,
  p_user_id uuid,
  p_offer_id text,
  p_recurring_contract_id text,
  p_amount_kopecks integer,
  p_currency text,
  p_period_start_ms bigint,
  p_period_end_ms bigint,
  p_paid_at_ms bigint
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_intent public.billing_v2_intents%ROWTYPE;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_receipt public.billing_v2_receipts%ROWTYPE;
  v_enabled boolean;
  v_credit integer;
  v_now_ms bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
  v_inserted integer;
BEGIN
  SELECT enabled INTO v_enabled FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;

  IF p_payment_id IS NULL OR length(btrim(p_payment_id)) NOT BETWEEN 1 AND 200
    OR p_recurring_contract_id IS NULL OR length(btrim(p_recurring_contract_id)) NOT BETWEEN 1 AND 200
    OR p_paid_at_ms IS NULL OR p_paid_at_ms > v_now_ms THEN
    RETURN 'mismatch';
  END IF;
  SELECT * INTO v_intent FROM public.billing_v2_intents WHERE id = p_intent_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_intent.user_id IS DISTINCT FROM p_user_id
    OR v_intent.provider IS DISTINCT FROM p_provider
    OR v_intent.provider_order_id IS DISTINCT FROM p_provider_order_id
    OR v_intent.offer_id IS DISTINCT FROM p_offer_id
    OR (v_intent.expected_contract_id IS NOT NULL AND v_intent.expected_contract_id IS DISTINCT FROM p_recurring_contract_id)
    OR v_intent.amount_kopecks IS DISTINCT FROM p_amount_kopecks
    OR v_intent.currency IS DISTINCT FROM p_currency
    OR v_intent.period_start_ms IS DISTINCT FROM p_period_start_ms
    OR v_intent.period_end_ms IS DISTINCT FROM p_period_end_ms
    OR p_paid_at_ms < v_intent.paid_from_ms
    OR p_paid_at_ms >= v_intent.paid_until_ms THEN
    RETURN 'mismatch';
  END IF;

  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = v_intent.user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;

  SELECT * INTO v_receipt FROM public.billing_v2_receipts
    WHERE provider = p_provider AND payment_id = p_payment_id;
  IF FOUND THEN
    IF v_receipt.intent_id = p_intent_id AND v_receipt.recurring_contract_id = p_recurring_contract_id
      AND v_receipt.paid_at_ms = p_paid_at_ms THEN RETURN 'duplicate'; END IF;
    RETURN 'conflict';
  END IF;
  IF EXISTS (SELECT 1 FROM public.billing_v2_receipts WHERE intent_id = p_intent_id) THEN RETURN 'conflict'; END IF;
  -- Defence in depth: no active, cancelled or historical legacy contract transfer.
  -- Enrollment and the future legacy webhook routing must also enforce cohort isolation.
  IF EXISTS (
    SELECT 1 FROM public.profiles
      WHERE user_id = v_account.user_id AND (lava_contract_id IS NOT NULL OR subscription_status <> 'demo')
  ) THEN RETURN 'legacy'; END IF;
  IF v_account.version <> v_intent.expected_version THEN RETURN 'conflict'; END IF;
  IF v_now_ms >= v_intent.period_end_ms THEN RETURN 'conflict'; END IF;

  -- A paid top-up is not evidence that the same contract's next charge changed.
  -- No upgrade RPC or provider schedule verification is wired on this stage.
  IF v_intent.kind = 'upgrade' THEN RETURN 'upgrade_unavailable'; END IF;

  IF v_intent.kind = 'renewal' THEN
    IF v_account.plan <> v_intent.target_plan OR v_account.provider IS DISTINCT FROM p_provider
      OR v_account.recurring_contract_id IS DISTINCT FROM p_recurring_contract_id
      OR v_account.period_end_ms IS DISTINCT FROM p_period_start_ms THEN RETURN 'conflict'; END IF;
    IF v_now_ms < v_intent.period_start_ms THEN RETURN 'not_yet_effective'; END IF;
    v_credit := CASE WHEN v_intent.target_plan = 'full' THEN 2500 ELSE 0 END;
  ELSE
    IF (v_account.plan <> 'free' AND v_account.period_end_ms > p_period_start_ms)
      OR v_now_ms < v_intent.period_start_ms THEN RETURN 'conflict'; END IF;
    v_credit := CASE WHEN v_intent.target_plan = 'full' THEN 2500 ELSE 0 END;
  END IF;

  -- Unique charge AND unique intent; losing either race never updates the account.
  BEGIN
    INSERT INTO public.billing_v2_receipts (
      provider, payment_id, intent_id, user_id, offer_id, recurring_contract_id, amount_kopecks, currency,
      paid_at_ms, period_start_ms, period_end_ms, applied_version, credit_grant
    ) VALUES (
      p_provider, p_payment_id, p_intent_id, p_user_id, p_offer_id, p_recurring_contract_id, p_amount_kopecks,
      p_currency, p_paid_at_ms, p_period_start_ms, p_period_end_ms, v_account.version + 1, v_credit
    ) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    IF v_inserted <> 1 THEN RETURN 'conflict'; END IF;

    UPDATE public.billing_v2_accounts SET
      version = version + 1, plan = v_intent.target_plan, provider = p_provider,
      recurring_contract_id = p_recurring_contract_id, period_start_ms = p_period_start_ms,
      period_end_ms = p_period_end_ms, credit_grant = v_credit, credit_balance = v_credit
    WHERE user_id = p_user_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'billing v2 account disappeared'; END IF;
  EXCEPTION WHEN unique_violation THEN
    -- Roll back the receipt too if this provider contract already belongs to another account.
    RETURN 'conflict';
  END;

  RETURN 'applied';
END;
$$;
REVOKE ALL ON FUNCTION public.apply_billing_v2_verified_invoice(
  uuid, text, text, text, uuid, text, text, integer, text, bigint, bigint, bigint
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_billing_v2_verified_invoice(
  uuid, text, text, text, uuid, text, text, integer, text, bigint, bigint, bigint
) TO service_role;
