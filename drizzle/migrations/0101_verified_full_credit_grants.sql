-- Inactive accounting foundation: no storefront, webhook or balance reader calls this RPC.
-- Requires explicit privileged configuration and verified server-side contract binding.
CREATE TABLE public.verified_full_credit_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  full_product_id uuid,
  full_offer_id uuid,
  CHECK (NOT enabled OR (full_product_id IS NOT NULL AND full_offer_id IS NOT NULL
    AND full_product_id <> full_offer_id))
);
INSERT INTO public.verified_full_credit_settings (singleton) VALUES (true);

CREATE TABLE public.verified_full_contracts (
  root_contract_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  bound_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id <> offer_id),
  UNIQUE (root_contract_id, user_id, product_id, offer_id)
);

CREATE TABLE public.verified_full_credit_grants (
  invoice_id uuid PRIMARY KEY,
  root_contract_id uuid NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  payment_kind text NOT NULL CHECK (payment_kind IN ('first', 'renewal')),
  paid_period_start timestamptz NOT NULL,
  paid_period_end timestamptz NOT NULL,
  credits integer NOT NULL DEFAULT 2500 CHECK (credits = 2500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (root_contract_id, user_id, product_id, offer_id)
    REFERENCES public.verified_full_contracts (root_contract_id, user_id, product_id, offer_id)
    ON DELETE CASCADE,
  CHECK (paid_period_end > paid_period_start),
  CHECK ((payment_kind = 'first') = (invoice_id = root_contract_id)),
  UNIQUE (root_contract_id, paid_period_start)
);
CREATE INDEX verified_full_credit_grants_user_period_idx
  ON public.verified_full_credit_grants (user_id, paid_period_start, paid_period_end);

ALTER TABLE public.verified_full_credit_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_full_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_full_credit_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verified_full_credit_settings, public.verified_full_contracts,
  public.verified_full_credit_grants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.verified_full_credit_settings, public.verified_full_contracts,
  public.verified_full_credit_grants TO service_role;
GRANT INSERT ON public.verified_full_contracts TO service_role;

CREATE FUNCTION public.record_verified_full_credit_grant(
  p_root uuid, p_invoice uuid, p_user uuid, p_product uuid, p_offer uuid,
  p_kind text, p_amount_minor integer, p_currency text,
  p_period_start timestamptz, p_period_end timestamptz
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_invoice public.verified_full_credit_grants%ROWTYPE;
BEGIN
  -- These are assertions about verified receipt data, not a substitute for provider verification.
  IF p_root IS NULL OR p_invoice IS NULL OR p_user IS NULL OR p_product IS NULL OR p_offer IS NULL
    OR p_amount_minor IS DISTINCT FROM 499000 OR p_currency IS DISTINCT FROM 'RUB'
    OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_end <= p_period_start
    OR p_kind IS NULL OR p_kind NOT IN ('first', 'renewal')
    OR (p_kind = 'first') IS DISTINCT FROM (p_invoice = p_root) THEN
    RETURN 'invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.verified_full_credit_settings
    WHERE singleton AND enabled AND full_product_id = p_product AND full_offer_id = p_offer
  ) THEN RETURN 'closed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.verified_full_contracts
    WHERE root_contract_id = p_root AND user_id = p_user AND product_id = p_product AND offer_id = p_offer
  ) THEN RETURN 'unbound'; END IF;

  -- One lock per invoice (global) then per user (across contracts); held to transaction end.
  PERFORM pg_catalog.pg_advisory_xact_lock(15164990, pg_catalog.hashtext(p_invoice::text));
  PERFORM pg_catalog.pg_advisory_xact_lock(15162500, pg_catalog.hashtext(p_user::text));
  SELECT * INTO v_invoice FROM public.verified_full_credit_grants WHERE invoice_id = p_invoice;
  IF FOUND THEN
    IF v_invoice.root_contract_id = p_root AND v_invoice.user_id = p_user
      AND v_invoice.product_id = p_product AND v_invoice.offer_id = p_offer
      AND v_invoice.payment_kind = p_kind AND v_invoice.paid_period_start = p_period_start
      AND v_invoice.paid_period_end = p_period_end THEN RETURN 'duplicate'; END IF;
    RETURN 'conflict';
  END IF;
  IF p_kind = 'renewal' AND NOT EXISTS (
    SELECT 1 FROM public.verified_full_credit_grants WHERE invoice_id = p_root AND payment_kind = 'first'
  ) THEN RETURN 'retry_first_missing'; END IF;
  -- Prevent overlapping paid periods, including a second root accidentally purchased in parallel.
  IF EXISTS (
    SELECT 1 FROM public.verified_full_credit_grants
    WHERE user_id = p_user AND paid_period_start < p_period_end AND paid_period_end > p_period_start
  ) THEN RETURN 'conflict'; END IF;

  INSERT INTO public.verified_full_credit_grants (
    invoice_id, root_contract_id, user_id, product_id, offer_id, payment_kind, paid_period_start, paid_period_end
  ) VALUES (p_invoice, p_root, p_user, p_product, p_offer, p_kind, p_period_start, p_period_end);
  RETURN 'granted';
END;
$$;

REVOKE ALL ON FUNCTION public.record_verified_full_credit_grant(
  uuid, uuid, uuid, uuid, uuid, text, integer, text, timestamptz, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_full_credit_grant(
  uuid, uuid, uuid, uuid, uuid, text, integer, text, timestamptz, timestamptz
) TO service_role;
