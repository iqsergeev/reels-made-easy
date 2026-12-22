-- Воронка «Видео с подложкой» в чате OKI + вкладка «Подложки» в «Моём контенте».
-- 1. public.user_overlays: библиотека загруженных подложек пользователя с мягким удалением (deleted_at),
--    RLS строго для владельца и проверкой демо-лимита (5 активных файлов без подписки).
-- 2. public.overlay_autogen_runs: учёт дневных автосозданий и идемпотентность cron-джобы.
-- 3. Storage bucket overlays с доступом строго по префиксу user_id.
-- Миграция полностью идемпотентна (IF NOT EXISTS / OR REPLACE).

CREATE TABLE IF NOT EXISTS public.user_overlays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL DEFAULT 'video.mp4',
  file_size bigint,
  content_type text NOT NULL DEFAULT 'video/mp4',
  preview_path text,
  duration numeric(6,2),
  used_count integer NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_overlays_user_active_idx
  ON public.user_overlays (user_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS user_overlays_user_lru_idx
  ON public.user_overlays (user_id, last_used_at NULLS FIRST)
  WHERE deleted_at IS NULL;

ALTER TABLE public.user_overlays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "overlays_select_own" ON public.user_overlays;
CREATE POLICY "overlays_select_own"
  ON public.user_overlays
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "overlays_insert_own" ON public.user_overlays;
CREATE POLICY "overlays_insert_own"
  ON public.user_overlays
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "overlays_update_own" ON public.user_overlays;
CREATE POLICY "overlays_update_own"
  ON public.user_overlays
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Физическое удаление через RLS не даём: только мягкое удаление через update deleted_at.

CREATE OR REPLACE FUNCTION public.enforce_user_overlays_demo_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  has_paid boolean;
  active_count integer;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = NEW.user_id
      AND p.subscription_status IN ('active', 'cancelled')
      AND p.subscription_expires_at IS NOT NULL
      AND p.subscription_expires_at > now()
  ) INTO has_paid;

  IF has_paid THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer
  INTO active_count
  FROM public.user_overlays o
  WHERE o.user_id = NEW.user_id
    AND o.deleted_at IS NULL
    AND (TG_OP = 'INSERT' OR o.id <> NEW.id);

  IF active_count >= 5 THEN
    RAISE EXCEPTION 'demo_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_overlays_demo_limit ON public.user_overlays;
CREATE TRIGGER trg_user_overlays_demo_limit
  BEFORE INSERT ON public.user_overlays
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_user_overlays_demo_limit();

CREATE TABLE IF NOT EXISTS public.overlay_autogen_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  overlay_id uuid REFERENCES public.user_overlays(id) ON DELETE SET NULL,
  reel_id uuid,
  run_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  status text NOT NULL DEFAULT 'queued',
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS overlay_autogen_runs_user_overlay_date_uidx
  ON public.overlay_autogen_runs (user_id, overlay_id, run_date)
  WHERE overlay_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS overlay_autogen_runs_user_date_idx
  ON public.overlay_autogen_runs (user_id, run_date);

ALTER TABLE public.overlay_autogen_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "overlay_autogen_runs_select_own" ON public.overlay_autogen_runs;
CREATE POLICY "overlay_autogen_runs_select_own"
  ON public.overlay_autogen_runs
  FOR SELECT
  USING (auth.uid() = user_id);

-- Storage bucket overlays (приватный, доступ только по префиксу user_id)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('overlays', 'overlays', false)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "overlays_storage_select_own" ON storage.objects;
    CREATE POLICY "overlays_storage_select_own"
      ON storage.objects
      FOR SELECT
      USING (bucket_id = 'overlays' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS "overlays_storage_insert_own" ON storage.objects;
    CREATE POLICY "overlays_storage_insert_own"
      ON storage.objects
      FOR INSERT
      WITH CHECK (bucket_id = 'overlays' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS "overlays_storage_update_own" ON storage.objects;
    CREATE POLICY "overlays_storage_update_own"
      ON storage.objects
      FOR UPDATE
      USING (bucket_id = 'overlays' AND (storage.foldername(name))[1] = auth.uid()::text)
      WITH CHECK (bucket_id = 'overlays' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS "overlays_storage_delete_own" ON storage.objects;
    CREATE POLICY "overlays_storage_delete_own"
      ON storage.objects
      FOR DELETE
      USING (bucket_id = 'overlays' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;
