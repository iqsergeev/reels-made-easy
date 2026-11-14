-- Демо-лимит на уровне базы: без активной подписки у пользователя может быть
-- только одна партия (queued/processing/ready). Упавшие партии не считаются.
-- Правило совпадает с src/lib/demo-limit.ts и src/lib/subscription.ts.
CREATE INDEX IF NOT EXISTS reel_batches_user_status ON public.reel_batches (user_id, status);

CREATE OR REPLACE FUNCTION public.enforce_demo_batch_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE used integer; active boolean;
BEGIN
  -- Служебные операции сайта (service_role) лимит не трогает.
  IF coalesce(auth.role(), '') = 'service_role' THEN RETURN NEW; END IF;
  -- Две одновременные вставки одного пользователя идут по очереди.
  PERFORM pg_advisory_xact_lock(hashtextextended('reel_batches_demo:' || NEW.user_id::text, 0));
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = NEW.user_id
      AND p.subscription_status = 'active'
      AND p.subscription_expires_at IS NOT NULL
      AND p.subscription_expires_at > now()
  ) INTO active;
  IF active THEN RETURN NEW; END IF;
  SELECT count(*) INTO used FROM public.reel_batches b
  WHERE b.user_id = NEW.user_id AND b.status IN ('queued', 'processing', 'ready');
  IF used >= 1 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING HINT = 'Subscription required to create another batch';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_demo_batch_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_demo_batch_limit ON public.reel_batches;
CREATE TRIGGER enforce_demo_batch_limit BEFORE INSERT ON public.reel_batches
FOR EACH ROW EXECUTE FUNCTION public.enforce_demo_batch_limit();
