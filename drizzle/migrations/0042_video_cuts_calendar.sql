-- «Нарезка видео» в «Календаре»: клипы из нарезки можно вручную поставить в календарь
-- или опубликовать сразу. Клип становится обычным готовым роликом (reel_batch_outputs),
-- поэтому публикация, доплата за аккаунт, режим Reels и музыка работают как везде.
--
-- reel_batches.kind = 'cuts' - служебная партия задачи нарезки (одна на задачу), без шаблона
--   и без исходников; создаётся сервером (service_role) только по нажатию человека.
--   Автопилот такие ролики сам в календарь не ставит и не снимает с публикации.
-- video_cut_clips.output_id - какой строкой календаря стал клип (NULL - ещё не в календаре).
-- video_cut_jobs.batch_id   - служебная партия задачи.
--
-- Идемпотентна.

ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_kind_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_kind_check
  CHECK (kind IN ('standard', 'reach', 'cuts'));

ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_kind_template_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_kind_template_check
  CHECK (
    (kind = 'standard' AND template_id IS NULL)
    OR (kind = 'reach' AND template_id IS NOT NULL)
    OR (kind = 'cuts' AND template_id IS NULL)
  );

ALTER TABLE public.video_cut_jobs ADD COLUMN IF NOT EXISTS batch_id uuid
  REFERENCES public.reel_batches (id) ON DELETE SET NULL;
ALTER TABLE public.video_cut_clips ADD COLUMN IF NOT EXISTS output_id uuid
  REFERENCES public.reel_batch_outputs (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS video_cut_clips_output_idx
  ON public.video_cut_clips (output_id) WHERE output_id IS NOT NULL;

-- Партию нарезки вставляет только сервер: пользователь своими правами её не создаст.
CREATE OR REPLACE FUNCTION public.enforce_cuts_batch_server_only()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
BEGIN
  IF NEW.kind = 'cuts' AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'cuts_batch_server_only' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS enforce_cuts_batch_server_only ON public.reel_batches;
CREATE TRIGGER enforce_cuts_batch_server_only
  BEFORE INSERT OR UPDATE OF kind ON public.reel_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_cuts_batch_server_only();
