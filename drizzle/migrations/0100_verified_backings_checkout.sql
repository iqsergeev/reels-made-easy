-- Private binding between the authenticated xReels owner, the server-selected offer and Lava's contract.
-- No purchase is created by this migration and no existing profile is reclassified.
CREATE TABLE IF NOT EXISTS public.verified_backings_checkouts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  buyer_email text NOT NULL,
  product_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  product_name text NOT NULL,
  offer_name text NOT NULL,
  state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating','issued','active','closed')),
  root_contract_id uuid UNIQUE,
  payment_url text,
  event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS verified_backings_one_open_checkout
  ON public.verified_backings_checkouts (user_id) WHERE state <> 'closed';
ALTER TABLE public.verified_backings_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.verified_backings_checkouts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verified_backings_checkouts TO service_role;

-- Each provider receipt is immutably assigned to the first contract, including its renewals.
CREATE TABLE IF NOT EXISTS public.verified_backings_receipts (
  contract_id uuid PRIMARY KEY,
  checkout_id uuid NOT NULL REFERENCES public.verified_backings_checkouts(id) ON DELETE CASCADE
);
ALTER TABLE public.verified_backings_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.verified_backings_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verified_backings_receipts TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_verified_backings_checkout(
  p_id uuid, p_user_id uuid, p_email text, p_product_id uuid, p_offer_id uuid,
  p_product_name text, p_offer_name text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id AND lower(email) = p_email AND email_confirmed_at IS NOT NULL)
    THEN RETURN 'identity_mismatch'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('backings:' || p_user_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND subscription_expires_at > now())
    THEN RETURN 'already_subscribed'; END IF;
  INSERT INTO public.verified_backings_checkouts (id, user_id, buyer_email, product_id, offer_id, product_name, offer_name)
  VALUES (p_id, p_user_id, p_email, p_product_id, p_offer_id, p_product_name, p_offer_name)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'pending'; END IF;
  RETURN 'reserved';
END;
$$;

-- Called only after matching the provider's authenticated webhook to a verified invoice under the new flow.
-- Do not call the generic legacy RPC for these contracts.
CREATE OR REPLACE FUNCTION public.apply_verified_backings_event(
  p_checkout_id uuid, p_contract_id uuid, p_event_kind text, p_event_at timestamptz, p_expires_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  checkout public.verified_backings_checkouts%ROWTYPE;
  profile public.profiles%ROWTYPE;
  matched_owner uuid;
BEGIN
  IF p_event_kind IS NULL OR p_event_kind NOT IN ('first','renewal','cancel','revoke') OR p_event_at IS NULL OR p_expires_at IS NULL
     OR p_event_at > now() + interval '5 minutes' OR p_contract_id IS NULL
    THEN RETURN 'invalid'; END IF;
  SELECT * INTO checkout FROM public.verified_backings_checkouts WHERE id = p_checkout_id FOR UPDATE;
  IF NOT FOUND OR checkout.root_contract_id IS NULL OR checkout.state = 'creating' THEN RETURN 'unbound'; END IF;
  IF p_event_kind = 'first' AND p_contract_id IS DISTINCT FROM checkout.root_contract_id THEN RETURN 'mismatch'; END IF;
  IF p_event_kind = 'renewal' AND p_contract_id = checkout.root_contract_id THEN RETURN 'mismatch'; END IF;
  IF p_event_kind IN ('first','renewal') AND
    (p_expires_at <= p_event_at OR p_expires_at > p_event_at + interval '32 days')
    THEN RETURN 'invalid'; END IF;
  IF checkout.event_at IS NOT NULL AND (checkout.event_at > p_event_at OR
    (checkout.event_at = p_event_at AND (checkout.state = 'closed' OR p_event_kind IN ('first','renewal'))))
    THEN RETURN 'duplicate_or_older'; END IF;
  -- A cancellation/reversal is terminal for this chain; a later payment requires manual review.
  IF checkout.state = 'closed' THEN RETURN 'closed'; END IF;
  IF p_event_kind = 'renewal' AND checkout.state <> 'active' THEN RETURN 'unbound'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = checkout.user_id AND
    lower(email) = checkout.buyer_email AND email_confirmed_at IS NOT NULL)
    THEN RETURN 'identity_mismatch'; END IF;

  SELECT * INTO profile FROM public.profiles WHERE user_id = checkout.user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'identity_mismatch'; END IF;
  SELECT checkout_id INTO matched_owner FROM public.verified_backings_receipts WHERE contract_id = profile.lava_contract_id;
  -- Never overwrite a still-paid legacy subscription or a separately billed contract.
  IF p_event_kind IN ('first','renewal') AND profile.subscription_expires_at > now()
     AND matched_owner IS DISTINCT FROM checkout.id THEN RETURN 'different_subscription'; END IF;
  IF (p_event_kind IN ('first','renewal') OR matched_owner = checkout.id) AND
      profile.lava_event_at IS NOT NULL AND profile.lava_event_at > p_event_at THEN RETURN 'duplicate_or_older'; END IF;
  IF p_event_kind = 'renewal' AND matched_owner = checkout.id AND p_expires_at <= profile.subscription_expires_at
    THEN RETURN 'invalid'; END IF;
  IF p_event_kind IN ('cancel','revoke') THEN
    IF matched_owner = checkout.id THEN
      UPDATE public.profiles SET subscription_status = 'cancelled',
        subscription_expires_at = least(subscription_expires_at, p_expires_at), lava_event_at = p_event_at
        WHERE user_id = checkout.user_id;
    END IF;
    UPDATE public.verified_backings_checkouts SET state = 'closed', event_at = p_event_at, payment_url = NULL
      WHERE id = checkout.id;
    RETURN 'applied';
  END IF;

  INSERT INTO public.verified_backings_receipts (contract_id, checkout_id)
  VALUES (p_contract_id, checkout.id) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT checkout_id INTO matched_owner FROM public.verified_backings_receipts WHERE contract_id = p_contract_id;
    IF matched_owner IS DISTINCT FROM checkout.id THEN RETURN 'mismatch'; END IF;
    RETURN 'duplicate_or_older';
  END IF;
  INSERT INTO public.verified_production_purchases(contract_id, user_id, provider, offer_id)
  VALUES (p_contract_id, checkout.user_id, 'lava', checkout.offer_id) ON CONFLICT DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.verified_production_purchases WHERE
      contract_id = p_contract_id AND user_id = checkout.user_id AND offer_id = checkout.offer_id AND provider = 'lava') THEN
    RAISE EXCEPTION 'Contract binding conflict';
  END IF;
  UPDATE public.profiles SET subscription_status = 'active', subscription_expires_at = p_expires_at,
    lava_event_at = p_event_at, lava_contract_id = p_contract_id WHERE user_id = checkout.user_id;
  UPDATE public.verified_backings_checkouts SET state = 'active', event_at = p_event_at, payment_url = NULL
    WHERE id = checkout.id;
  RETURN 'applied';
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_verified_backings_checkout(uuid,uuid,text,uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_verified_backings_event(uuid,uuid,text,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_verified_backings_checkout(uuid,uuid,text,uuid,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_verified_backings_event(uuid,uuid,text,timestamptz,timestamptz) TO service_role;

-- Privileged, verified import only: canonical merchant roots, not profile/child IDs.
-- Do not populate this table from a webhook, receipt amount, title, or profile fallback.
CREATE TABLE IF NOT EXISTS public.verified_legacy_lava_roots (
  root_contract_id uuid PRIMARY KEY,
  product_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  buyer_email text NOT NULL CHECK (buyer_email = lower(trim(buyer_email)) AND length(buyer_email) BETWEEN 3 AND 255),
  verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.verified_legacy_lava_roots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.verified_legacy_lava_roots FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.verified_legacy_lava_roots TO service_role;
