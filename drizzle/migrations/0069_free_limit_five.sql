-- Бесплатный тариф: до пяти подложек суммарно (было три). Правило совпадает с DEMO_VIDEOS в src/lib/demo-limit.ts.
-- Правило «на подложку один заголовок или один сценарий» проверяет сервер (queueRegularReelBatch и автопилот).
-- Заменяем только числа в трёх функциях: лимит партии, лимит строк и условие открытия автопилота (демо израсходовано).
-- Триггеры уже висят на этих функциях, пересоздавать их не нужно. Идемпотентна.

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
  IF used >= 5 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING HINT = 'Subscription required to upload more demo clips';
  END IF;
  RETURN NEW;
END;
$$;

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
  IF used > 5 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING HINT = 'Subscription required to upload more demo clips';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public._autopilot_conditions(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_user IS NOT NULL
    AND (
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = p_user AND p.unpack_completed_at IS NOT NULL)
      OR EXISTS (
        SELECT 1 FROM public.onboarding_chats o
        WHERE o.user_id = p_user
          AND (
            o.completed_at IS NOT NULL
            OR (
              o.state -> 'direction' ->> 'confirmed' = 'true'
              AND jsonb_typeof(o.state -> 'results' -> 'hooks') = 'array'
              AND jsonb_array_length(o.state -> 'results' -> 'hooks') > 0
            )
          )
      )
      OR EXISTS (SELECT 1 FROM public.reel_batches b WHERE b.user_id = p_user)
    )
    AND EXISTS (
      SELECT 1 FROM public.reel_batches b
      WHERE b.user_id = p_user AND b.status = 'ready' AND COALESCE(b.kind, '') <> 'cuts'
    )
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = p_user
          AND p.subscription_status = 'active'
          AND p.subscription_expires_at IS NOT NULL
          AND p.subscription_expires_at > now()
      )
      OR (
        SELECT COALESCE(SUM(b.source_count), 0) FROM public.reel_batches b
        WHERE b.user_id = p_user
          AND b.status IN ('queued', 'processing', 'ready')
          AND COALESCE(b.kind, '') <> 'cuts'
      ) >= 5
    );
$$;
