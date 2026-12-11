-- «Цех» (1.391): сборка переживает перезагрузку страницы. Только добавляющая, повторяемая.
--
-- workshop_drafts.build_requested_at - человек нажал «Собрать», а ролик ещё не ушёл в очередь сборки
--   (пишутся описания и т.п.). Раньше это знала только память страницы: перезагрузка обрывала цепочку,
--   заготовка тихо оставалась «без сборки». Теперь после перезагрузки страница находит такие заготовки
--   по этому полю и доводит их до сборки. Сбрасывается, когда заготовку взяли в сборку или вернули.
-- reel_batches.processing_started_at - когда партию взял воркер. Нужен, чтобы зависшую в «processing»
--   (воркер упал) партию можно было честно пометить сбоем, а не показывать «Монтаж» вечно.

ALTER TABLE public.workshop_drafts ADD COLUMN IF NOT EXISTS build_requested_at timestamptz;
ALTER TABLE public.reel_batches ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;

CREATE INDEX IF NOT EXISTS workshop_drafts_build_requested_idx
  ON public.workshop_drafts (user_id, build_requested_at)
  WHERE build_requested_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS reel_batches_processing_started_idx
  ON public.reel_batches (processing_started_at)
  WHERE status = 'processing';

-- Время взятия в работу ставит база сама, воркер и claim_reel_batch не меняются.
CREATE OR REPLACE FUNCTION public.set_batch_processing_started()
RETURNS trigger LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'processing' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'processing') THEN
    NEW.processing_started_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_batch_processing_started ON public.reel_batches;
CREATE TRIGGER set_batch_processing_started
  BEFORE INSERT OR UPDATE OF status ON public.reel_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_batch_processing_started();

-- Уже идущие сборки считаем начавшимися сейчас: их не пометят сбоем раньше срока.
UPDATE public.reel_batches SET processing_started_at = now()
  WHERE status = 'processing' AND processing_started_at IS NULL;
