-- Демо-лимит на уровне базы: без активной подписки у пользователя может быть
-- не больше трёх подложек суммарно во всех партиях (queued/processing/ready).
-- Можно несколько партий (например, сначала 1, потом ещё 2), пока общее число
-- роликов не больше 3. Упавшие партии не считаются.
-- Правило совпадает с src/lib/demo-limit.ts (DEMO_VIDEOS = 3).
-- Эта миграция заменяет прежнее правило «одна партия» из 0006/0009.

CREATE INDEX IF NOT EXISTS reel_batches_user_status ON public.reel_batches (user_id, status);

CREATE OR REPLACE FUNCTION public.demo_counted_video_count(p_user_id uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE used integer;
BEGIN
  SELECT count(*) INTO used
  FROM public.reel_batch_assets a
  JOIN public.reel_batches b ON b.id = a.batch_id
  WHERE b.user_id = p_user_id AND b.status IN ('queued', 'processing', 'ready');
  RETURN coalesce(used, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.demo_counted_video_count(uuid) FROM PUBLIC, anon, authenticated;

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
  used := public.demo_counted_video_count(NEW.user_id);
  IF used >= 3 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING HINT = 'Subscription required to upload more demo clips';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_demo_batch_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_demo_batch_limit ON public.reel_batches;
CREATE TRIGGER enforce_demo_batch_limit BEFORE INSERT ON public.reel_batches
FOR EACH ROW EXECUTE FUNCTION public.enforce_demo_batch_limit();

-- Ассеты проверяем отдельно: партия создаётся раньше роликов, и два параллельных
-- запроса могли бы обойти лимит, если смотреть только на число партий.
CREATE OR REPLACE FUNCTION public.enforce_demo_asset_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE used integer; active boolean; owner uuid;
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN RETURN NEW; END IF;
  SELECT user_id INTO owner FROM public.reel_batches WHERE id = NEW.batch_id;
  IF owner IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('reel_batches_demo:' || owner::text, 0));
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = owner
      AND p.subscription_status = 'active'
      AND p.subscription_expires_at IS NOT NULL
      AND p.subscription_expires_at > now()
  ) INTO active;
  IF active THEN RETURN NEW; END IF;
  -- AFTER INSERT: в used уже входит новая строка (и соседние из того же INSERT).
  used := public.demo_counted_video_count(owner);
  IF used > 3 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING HINT = 'Subscription required to upload more demo clips';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_demo_asset_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_demo_asset_limit ON public.reel_batch_assets;
CREATE TRIGGER enforce_demo_asset_limit AFTER INSERT ON public.reel_batch_assets
FOR EACH ROW EXECUTE FUNCTION public.enforce_demo_asset_limit();
