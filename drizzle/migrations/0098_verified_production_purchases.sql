-- No automatic grants. Only a verified billing backend may insert a purchase, after checking the
-- canonical offer id and the provider's successful subscription contract. A mere return URL,
-- receipt amount, offer name or generic subscription flag must never write this record.
CREATE TABLE IF NOT EXISTS public.verified_production_purchases (
  contract_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider = 'lava'),
  offer_id uuid NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.verified_production_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.verified_production_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verified_production_purchases TO service_role;
