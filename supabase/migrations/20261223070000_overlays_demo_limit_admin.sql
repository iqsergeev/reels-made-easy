-- Админ (user_features.is_admin) не упирается в демо-лимит 5 подложек
CREATE OR REPLACE FUNCTION public.enforce_user_overlays_demo_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  has_paid boolean;
  active_count integer;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.user_features f WHERE f.user_id = NEW.user_id AND f.is_admin = true
  ) OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = NEW.user_id
      AND p.subscription_status IN ('active', 'cancelled')
      AND p.subscription_expires_at IS NOT NULL
      AND p.subscription_expires_at > now()
  ) INTO has_paid;
  IF has_paid THEN
    RETURN NEW;
  END IF;
  SELECT count(*)::integer INTO active_count FROM public.user_overlays o
  WHERE o.user_id = NEW.user_id AND o.deleted_at IS NULL AND (TG_OP = 'INSERT' OR o.id <> NEW.id);
  IF active_count >= 5 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$fn$;
