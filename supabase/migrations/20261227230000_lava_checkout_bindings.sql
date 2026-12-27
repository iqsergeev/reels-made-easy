-- Привязка созданных счетов Lava.top (invoice_id / contractId) к аккаунту регистрации (user_id + email).
-- Нужна, чтобы оплата подписки, докупки кредитов и реферальное начисление 20% всегда привязывались
-- к аккаунту регистрации, даже если в форме оплаты клиент указал другую почту.

CREATE TABLE IF NOT EXISTS public.lava_checkout_bindings (
  invoice_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_email text NOT NULL,
  kind text NOT NULL DEFAULT 'subscription',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lava_checkout_bindings_user_created_idx
  ON public.lava_checkout_bindings (user_id, created_at DESC);

ALTER TABLE public.lava_checkout_bindings ENABLE ROW LEVEL SECURITY;
