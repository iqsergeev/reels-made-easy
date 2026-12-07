-- 0072: ролик из «Цеха» подтверждается один раз - на черновике («Подтвердить и собрать»).
-- До этого после сборки ролик ещё раз ждал «Подтвердить» (approved_at пустой, 0061) и висел в «Цехе»
-- как «Ждёт проверки». Теперь выход партии, собранной из черновика (workshop_drafts.batch_id), подтверждается
-- сам при вставке и сразу уходит в «Библиотеку». Остальное (автоподтверждение, не-standard партии) - как в 0061.
-- Уже застрявшие ролики из подтверждённых черновиков подтверждаем задним числом: данные не удаляются,
-- ставится только approved_at. Идемпотентна.

CREATE OR REPLACE FUNCTION public.reel_output_auto_approve()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kind text;
  v_user uuid;
  v_auto boolean;
BEGIN
  IF NEW.approved_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT b.kind, b.user_id INTO v_kind, v_user FROM public.reel_batches b WHERE b.id = NEW.batch_id;
  IF coalesce(v_kind, 'standard') <> 'standard' THEN
    NEW.approved_at := now();
    RETURN NEW;
  END IF;
  -- Партия собрана из черновиков «Цеха»: человек уже подтвердил текст до сборки.
  IF EXISTS (SELECT 1 FROM public.workshop_drafts d WHERE d.batch_id = NEW.batch_id) THEN
    NEW.approved_at := now();
    RETURN NEW;
  END IF;
  SELECT p.auto_approve INTO v_auto FROM public.profiles p WHERE p.user_id = v_user;
  IF coalesce(v_auto, false) THEN
    NEW.approved_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reel_output_auto_approve() FROM PUBLIC, anon, authenticated;

UPDATE public.reel_batch_outputs o
SET approved_at = coalesce(o.created_at, now())
WHERE o.approved_at IS NULL
  AND EXISTS (SELECT 1 FROM public.workshop_drafts d WHERE d.batch_id = o.batch_id);
