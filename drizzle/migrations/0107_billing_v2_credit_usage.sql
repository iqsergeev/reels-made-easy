-- A separate off switch; no production call site or legacy balance is changed.
ALTER TABLE public.billing_v2_switch ADD COLUMN usage_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.billing_v2_credit_operations (
  user_id uuid NOT NULL REFERENCES public.billing_v2_accounts(user_id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('oki_chat','oki_voice','oki_sales','mcp_hooks')),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  provider text NOT NULL,
  payment_id text NOT NULL,
  pack_version bigint NOT NULL CHECK (pack_version > 0),
  pack_start_ms bigint NOT NULL,
  pack_end_ms bigint NOT NULL CHECK (pack_end_ms > pack_start_ms),
  reserved integer NOT NULL CHECK (reserved BETWEEN 1 AND 2500),
  charged integer CHECK (charged BETWEEN 0 AND reserved),
  credited_back integer CHECK (credited_back BETWEEN 0 AND reserved - charged),
  reserved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  settled_at timestamptz,
  PRIMARY KEY (user_id, operation_id),
  FOREIGN KEY (provider, payment_id) REFERENCES public.billing_v2_receipts(provider, payment_id),
  CHECK ((charged IS NULL AND credited_back IS NULL AND settled_at IS NULL)
    OR (charged IS NOT NULL AND credited_back IS NOT NULL AND settled_at IS NOT NULL))
);
ALTER TABLE public.billing_v2_credit_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_v2_credit_operations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.billing_v2_credit_operations TO service_role;

CREATE FUNCTION public.reserve_billing_v2_credit_usage(
  p_user_id uuid, p_operation_id uuid, p_kind text, p_fingerprint text, p_max integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_allowed boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_op public.billing_v2_credit_operations%ROWTYPE;
  v_receipt public.billing_v2_receipts%ROWTYPE;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  SELECT enabled AND usage_enabled INTO v_allowed
    FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_allowed IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_user_id IS NULL OR p_operation_id IS NULL OR p_kind IS NULL
    OR p_kind NOT IN ('oki_chat','oki_voice','oki_sales','mcp_hooks')
    OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_max IS NULL OR p_max NOT BETWEEN 1 AND 2500 THEN RETURN 'invalid'; END IF;

  -- Same user row as subscription activation, renewal, and settlement.
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_eligible'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id)
    OR public.billing_v2_recurring_legacy(p_user_id) THEN RETURN 'legacy_conflict'; END IF;
  SELECT * INTO v_op FROM public.billing_v2_credit_operations
    WHERE user_id = p_user_id AND operation_id = p_operation_id;
  IF FOUND THEN
    IF v_op.kind <> p_kind OR v_op.fingerprint <> p_fingerprint OR v_op.reserved <> p_max
      THEN RETURN 'conflict'; END IF;
    RETURN CASE WHEN v_op.settled_at IS NULL THEN 'in_progress' ELSE 'duplicate' END;
  END IF;

  IF v_account.plan <> 'full' OR v_account.provider !~ '^sandbox-[a-z0-9-]{1,32}$'
    OR v_now < v_account.period_start_ms OR v_now >= v_account.period_end_ms
  THEN RETURN 'not_eligible'; END IF;
  -- The current pack must correspond to an applied, verified Full receipt.
  SELECT r.* INTO v_receipt FROM public.billing_v2_receipts r
    JOIN public.billing_v2_intents i ON i.id = r.intent_id AND i.target_plan = 'full'
    WHERE r.user_id = p_user_id
      AND r.provider = v_account.provider AND r.recurring_contract_id = v_account.recurring_contract_id
      AND r.applied_version = v_account.version AND r.credit_grant = v_account.credit_grant
      AND r.period_start_ms = v_account.period_start_ms AND r.period_end_ms = v_account.period_end_ms;
  IF NOT FOUND THEN RETURN 'not_eligible'; END IF;
  IF v_account.credit_balance < p_max THEN RETURN 'insufficient'; END IF;

  INSERT INTO public.billing_v2_credit_operations
    (user_id,operation_id,kind,fingerprint,provider,payment_id,pack_version,pack_start_ms,pack_end_ms,reserved)
  VALUES (p_user_id,p_operation_id,p_kind,p_fingerprint,v_receipt.provider,v_receipt.payment_id,
    v_account.version,v_account.period_start_ms,v_account.period_end_ms,p_max);
  UPDATE public.billing_v2_accounts SET credit_balance = credit_balance - p_max WHERE user_id = p_user_id;
  RETURN 'reserved';
END;
$$;

CREATE FUNCTION public.settle_billing_v2_credit_usage(
  p_user_id uuid, p_operation_id uuid, p_kind text, p_fingerprint text, p_actual integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_allowed boolean;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_op public.billing_v2_credit_operations%ROWTYPE;
  v_refund integer := 0;
  v_now bigint := floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint;
BEGIN
  -- Pausing NEW usage still allows verified settlements in the sandbox.
  SELECT enabled INTO v_allowed FROM public.billing_v2_switch WHERE singleton FOR SHARE;
  IF v_allowed IS DISTINCT FROM true THEN RETURN 'disabled'; END IF;
  IF p_user_id IS NULL OR p_operation_id IS NULL OR p_kind IS NULL
    OR p_kind NOT IN ('oki_chat','oki_voice','oki_sales','mcp_hooks')
    OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_actual IS NULL OR p_actual NOT BETWEEN 0 AND 2500 THEN RETURN 'invalid'; END IF;
  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_eligible'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id)
    OR public.billing_v2_recurring_legacy(p_user_id) THEN RETURN 'legacy_conflict'; END IF;
  SELECT * INTO v_op FROM public.billing_v2_credit_operations
    WHERE user_id = p_user_id AND operation_id = p_operation_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_op.kind <> p_kind OR v_op.fingerprint <> p_fingerprint OR p_actual > v_op.reserved
    THEN RETURN 'conflict'; END IF;
  IF v_op.settled_at IS NOT NULL
    THEN RETURN CASE WHEN v_op.charged = p_actual THEN 'duplicate' ELSE 'conflict' END; END IF;

  -- Refund unused reservation only in the same active paid pack. No rollover.
  IF v_account.version = v_op.pack_version AND v_account.provider = v_op.provider
    AND v_account.period_start_ms = v_op.pack_start_ms AND v_account.period_end_ms = v_op.pack_end_ms
    AND v_account.plan = 'full' AND v_now >= v_op.pack_start_ms AND v_now < v_op.pack_end_ms THEN
    v_refund := v_op.reserved - p_actual;
    IF v_refund > 0 THEN
      UPDATE public.billing_v2_accounts SET credit_balance = credit_balance + v_refund
        WHERE user_id = p_user_id;
    END IF;
  END IF;
  UPDATE public.billing_v2_credit_operations SET
    charged = p_actual, credited_back = v_refund, settled_at = statement_timestamp()
    WHERE user_id = p_user_id AND operation_id = p_operation_id;
  RETURN 'settled';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_billing_v2_credit_usage(uuid,uuid,text,text,integer),
  public.settle_billing_v2_credit_usage(uuid,uuid,text,text,integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_billing_v2_credit_usage(uuid,uuid,text,text,integer),
  public.settle_billing_v2_credit_usage(uuid,uuid,text,text,integer) TO service_role;
