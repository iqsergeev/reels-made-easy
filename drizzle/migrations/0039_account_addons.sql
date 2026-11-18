-- Доплата за аккаунт автопубликации (600 ₽/мес или $7.32/мес за каждый аккаунт).
--
-- app_settings - настройки сервиса, которые меняются строкой в базе (без секретов и env).
--   key = 'account_addon': {"offer_id": "<uuid оффера lava.top>" | null,
--                           "offer_name": "<название оффера в lava.top>",
--                           "enforce": true | false}
--   Пока offer_id пустой или enforce = false - публикация работает как раньше (без доплаты).
--   Включение: enable_account_addons('<offer_id>') - записывает оффер, включает проверку
--   и один раз выдаёт текущим подписчикам бесплатную публикацию в уже подключённые
--   аккаунты до конца оплаченного периода (source = 'grandfathered').
--
-- account_addons - оплаченные аккаунты. Строка создаётся при открытии оплаты (pending)
--   с id контракта lava.top; вебхук находит её по своему id контракта (первый платёж,
--   parentContractId продлений) и никогда не трогает profiles.subscription_*.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.app_settings TO service_role;

INSERT INTO public.app_settings (key, value)
VALUES ('account_addon', '{"offer_id": null, "offer_name": "Подключить аккаунт", "enforce": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.account_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  platform text CHECK (platform IS NULL OR platform IN ('instagram', 'tiktok', 'facebook')),
  zernio_account_id text,
  source text NOT NULL DEFAULT 'lava' CHECK (source IN ('lava', 'grandfathered')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'cancelled')),
  expires_at timestamptz,
  lava_contract_id uuid UNIQUE,
  last_contract_id uuid,
  lava_event_at timestamptz,
  currency text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_addons_user_idx ON public.account_addons (user_id);
CREATE INDEX IF NOT EXISTS account_addons_last_contract_idx ON public.account_addons (last_contract_id);
CREATE UNIQUE INDEX IF NOT EXISTS account_addons_grandfathered_uniq
  ON public.account_addons (user_id, zernio_account_id) WHERE source = 'grandfathered';

ALTER TABLE public.account_addons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_addons FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_addons TO authenticated;
GRANT ALL ON public.account_addons TO service_role;
DROP POLICY IF EXISTS "account_addons_select_own" ON public.account_addons;
CREATE POLICY "account_addons_select_own" ON public.account_addons
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Событие lava.top по доплате. Ищет строку по своим id контракта (первый платёж,
-- parentContractId, последний платёж). Не нашли и p_by_offer = false - 'not_addon':
-- вебхук обработает событие как основную подписку. p_by_offer = true (оффер доплаты
-- распознан по названию) - строка без аккаунта на почту покупателя, её можно привязать позже.
CREATE OR REPLACE FUNCTION public.apply_lava_addon(
  p_email text,
  p_contract_ids uuid[],
  p_status text,
  p_expires_at timestamptz,
  p_event_at timestamptz,
  p_contract_id uuid,
  p_currency text,
  p_by_offer boolean
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_user uuid;
  v_count integer;
BEGIN
  IF p_status NOT IN ('active', 'cancelled') OR p_event_at IS NULL OR (p_status = 'active' AND p_expires_at IS NULL) THEN
    RAISE EXCEPTION 'Invalid addon event';
  END IF;
  SELECT id INTO v_id FROM public.account_addons
    WHERE source = 'lava'
      AND (lava_contract_id = ANY (p_contract_ids) OR last_contract_id = ANY (p_contract_ids))
    ORDER BY created_at LIMIT 1;
  IF v_id IS NULL THEN
    IF NOT COALESCE(p_by_offer, false) THEN RETURN 'not_addon'; END IF;
    SELECT id INTO v_user FROM auth.users WHERE lower(email) = lower(trim(p_email));
    IF v_user IS NULL THEN RETURN 'user_not_found'; END IF;
    INSERT INTO public.account_addons (user_id, source, status, expires_at, lava_contract_id, last_contract_id, lava_event_at, currency)
    VALUES (v_user, 'lava', p_status, p_expires_at, p_contract_ids[1], p_contract_id, p_event_at, p_currency)
    ON CONFLICT (lava_contract_id) DO NOTHING;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count = 0 THEN RETURN 'duplicate_or_older'; END IF;
    RETURN 'applied';
  END IF;
  UPDATE public.account_addons SET
      status = p_status,
      expires_at = COALESCE(p_expires_at, expires_at),
      last_contract_id = COALESCE(p_contract_id, last_contract_id),
      lava_event_at = p_event_at,
      currency = COALESCE(p_currency, currency),
      updated_at = now()
    WHERE id = v_id
      AND (lava_event_at IS NULL OR lava_event_at < p_event_at
        OR (lava_event_at = p_event_at AND p_status = 'cancelled' AND status <> 'cancelled'));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate_or_older'; END IF;
  RETURN 'applied';
END;
$$;
REVOKE ALL ON FUNCTION public.apply_lava_addon(text, uuid[], text, timestamptz, timestamptz, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_lava_addon(text, uuid[], text, timestamptz, timestamptz, uuid, text, boolean) TO service_role;

-- Текущим подписчикам: бесплатная публикация в уже подключённые аккаунты до конца периода.
CREATE OR REPLACE FUNCTION public.grandfather_account_addons() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  INSERT INTO public.account_addons (user_id, platform, zernio_account_id, source, status, expires_at)
  SELECT p.user_id, a.platform, a.account_id, 'grandfathered', 'active', p.subscription_expires_at
  FROM public.profiles p
  CROSS JOIN LATERAL (VALUES
    ('instagram', p.zernio_account_id),
    ('tiktok', p.zernio_tiktok_account_id),
    ('facebook', p.zernio_facebook_account_id)
  ) AS a (platform, account_id)
  WHERE p.subscription_status = 'active'
    AND p.subscription_expires_at > now()
    AND a.account_id IS NOT NULL
  ON CONFLICT (user_id, zernio_account_id) WHERE source = 'grandfathered' DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.grandfather_account_addons() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grandfather_account_addons() TO service_role;

-- Включить доплату: оффер, проверка и (один раз) бесплатный период текущим подписчикам.
CREATE OR REPLACE FUNCTION public.enable_account_addons(p_offer_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  IF p_offer_id IS NULL THEN RAISE EXCEPTION 'Offer id required'; END IF;
  UPDATE public.app_settings
    SET value = value || jsonb_build_object('offer_id', p_offer_id::text, 'enforce', true), updated_at = now()
    WHERE key = 'account_addon';
  v_count := public.grandfather_account_addons();
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.enable_account_addons(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enable_account_addons(uuid) TO service_role;
