-- Докупка несгораемых пакетов кредитов через Lava.top (идемпотентная миграция).
-- topup_balance хранится отдельно от месячного balance, чтобы при смене месяца
-- сбрасывался только месячный пакет подписки, а докупленные кредиты не сгорали.

ALTER TABLE public.user_credits
  ADD COLUMN IF NOT EXISTS topup_balance integer NOT NULL DEFAULT 0 CHECK (topup_balance >= 0);

CREATE TABLE IF NOT EXISTS public.credit_topup_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  invoice_id text NOT NULL UNIQUE,
  offer_id text,
  offer_name text NOT NULL,
  pack_id text NOT NULL,
  credits integer NOT NULL CHECK (credits > 0),
  amount_rub numeric NOT NULL,
  currency text NOT NULL DEFAULT 'RUB',
  credited_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS credit_topup_purchases_user_credited_idx
  ON public.credit_topup_purchases (user_id, credited_at DESC);

ALTER TABLE public.credit_topup_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_topup_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.credit_topup_purchases TO authenticated;
GRANT ALL ON public.credit_topup_purchases TO service_role;

DO $$ BEGIN
  CREATE POLICY "Users read own credit topups"
  ON public.credit_topup_purchases FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Атомарное списание: сначала тратим месячный пакет (balance), остаток - из несгораемого topup_balance.
-- Возвращает новый общий остаток (balance + topup_balance) или NULL, если кредитов не хватает.
CREATE OR REPLACE FUNCTION public.debit_user_credits(p_user_id uuid, p_amount integer, p_reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
  v_topup integer;
  v_from_monthly integer;
  v_from_topup integer;
  v_new_balance integer;
  v_new_topup integer;
  v_total integer;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be positive';
  END IF;

  SELECT balance, topup_balance
    INTO v_balance, v_topup
    FROM public.user_credits
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND OR (v_balance + v_topup) < p_amount THEN
    RETURN NULL;
  END IF;

  v_from_monthly := LEAST(v_balance, p_amount);
  v_from_topup := p_amount - v_from_monthly;
  v_new_balance := v_balance - v_from_monthly;
  v_new_topup := v_topup - v_from_topup;
  v_total := v_new_balance + v_new_topup;

  UPDATE public.user_credits
     SET balance = v_new_balance,
         topup_balance = v_new_topup,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (user_id, delta, reason, balance_after)
  VALUES (p_user_id, -p_amount, left(coalesce(nullif(p_reason, ''), 'debit'), 200), v_total);

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.debit_user_credits(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.debit_user_credits(uuid, integer, text) TO service_role;

-- Идемпотентное начисление докупленного пакета кредитов по вебхуку Lava.top.
-- Возвращает новый общий баланс (balance + topup_balance) или NULL, если пользователь не найден.
CREATE OR REPLACE FUNCTION public.grant_lava_credit_topup(
  p_email text,
  p_invoice_id text,
  p_offer_id text,
  p_offer_name text,
  p_pack_id text,
  p_credits integer,
  p_amount numeric,
  p_currency text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_purchase_id uuid;
  v_total integer;
BEGIN
  IF p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'credits must be positive';
  END IF;
  IF nullif(trim(coalesce(p_invoice_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'invoice_id is required';
  END IF;

  SELECT id INTO v_user_id
    FROM auth.users
   WHERE lower(email) = lower(trim(p_email));

  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.credit_topup_purchases (
    user_id,
    email,
    invoice_id,
    offer_id,
    offer_name,
    pack_id,
    credits,
    amount_rub,
    currency
  ) VALUES (
    v_user_id,
    lower(trim(p_email)),
    trim(p_invoice_id),
    nullif(trim(coalesce(p_offer_id, '')), ''),
    left(coalesce(nullif(trim(p_offer_name), ''), trim(p_pack_id)), 200),
    left(trim(p_pack_id), 64),
    p_credits,
    coalesce(p_amount, 0),
    left(upper(coalesce(nullif(trim(p_currency), ''), 'RUB')), 10)
  )
  ON CONFLICT (invoice_id) DO NOTHING
  RETURNING id INTO v_purchase_id;

  IF v_purchase_id IS NULL THEN
    SELECT balance + topup_balance
      INTO v_total
      FROM public.user_credits
     WHERE user_id = v_user_id;
    RETURN coalesce(v_total, 0);
  END IF;

  INSERT INTO public.user_credits (
    user_id,
    monthly_allowance,
    balance,
    topup_balance,
    period_start,
    period_end,
    updated_at
  ) VALUES (
    v_user_id,
    100,
    100,
    p_credits,
    now(),
    now() + interval '1 month',
    now()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET topup_balance = public.user_credits.topup_balance + EXCLUDED.topup_balance,
        updated_at = now()
  RETURNING balance + topup_balance INTO v_total;

  INSERT INTO public.credit_ledger (user_id, delta, reason, balance_after)
  VALUES (v_user_id, p_credits, left('topup:' || trim(p_pack_id), 200), v_total);

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_lava_credit_topup(text, text, text, text, text, integer, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_lava_credit_topup(text, text, text, text, text, integer, numeric, text) TO service_role;
