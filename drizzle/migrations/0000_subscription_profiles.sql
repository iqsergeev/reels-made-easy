CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_status text NOT NULL DEFAULT 'demo' CHECK (subscription_status IN ('demo', 'active', 'cancelled')),
  subscription_expires_at timestamptz,
  lava_event_at timestamptz,
  lava_contract_id uuid
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own subscription" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE FUNCTION public.create_subscription_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_subscription_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER create_subscription_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_subscription_profile();
INSERT INTO public.profiles (user_id) SELECT id FROM auth.users ON CONFLICT (user_id) DO NOTHING;

CREATE FUNCTION public.apply_lava_subscription(p_email text, p_status text, p_expires_at timestamptz, p_event_at timestamptz, p_contract_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user_id uuid; v_count integer;
BEGIN
  IF p_status NOT IN ('active', 'cancelled') OR p_event_at IS NULL OR (p_status = 'active' AND p_expires_at IS NULL) THEN
    RAISE EXCEPTION 'Invalid subscription event';
  END IF;
  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_user_id IS NULL THEN RETURN 'user_not_found'; END IF;
  INSERT INTO public.profiles AS profile (user_id, subscription_status, subscription_expires_at, lava_event_at, lava_contract_id)
  VALUES (v_user_id, p_status, p_expires_at, p_event_at, p_contract_id)
  ON CONFLICT (user_id) DO UPDATE SET subscription_status = EXCLUDED.subscription_status,
    subscription_expires_at = EXCLUDED.subscription_expires_at, lava_event_at = EXCLUDED.lava_event_at,
    lava_contract_id = EXCLUDED.lava_contract_id
  WHERE profile.lava_event_at IS NULL OR profile.lava_event_at < EXCLUDED.lava_event_at
    OR (profile.lava_event_at = EXCLUDED.lava_event_at AND EXCLUDED.subscription_status = 'cancelled' AND profile.subscription_status <> 'cancelled');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RETURN 'duplicate_or_older'; END IF;
  RETURN 'applied';
END;
$$;
REVOKE ALL ON FUNCTION public.apply_lava_subscription(text, text, timestamptz, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_lava_subscription(text, text, timestamptz, timestamptz, uuid) TO service_role;