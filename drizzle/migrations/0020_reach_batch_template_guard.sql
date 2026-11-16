-- Охватные ролики из «Студии»: партия kind=reach может ссылаться только на шаблон,
-- который её владелец вправе использовать: готовый (ready) и либо из общей библиотеки,
-- либо свой (user_upload этого же пользователя).
--
-- Серверная функция createReachBatches уже проверяет это через RLS, но пользователь
-- может вставить строку в reel_batches напрямую (политика INSERT проверяет только
-- user_id). Без этой проверки он мог бы собрать ролик на чужом загруженном шаблоне
-- или на шаблоне, который ещё не разобран / отклонён.
--
-- Идемпотентна. На живую базу этим PR не применяется: только файл в репозитории.
-- Кабинет работает и без неё (проверка на сервере остаётся).

CREATE OR REPLACE FUNCTION public.enforce_reach_batch_template()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM 'reach' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.reach_templates t
    WHERE t.id = NEW.template_id
      AND t.status = 'ready'
      AND (
        (t.origin = 'library' AND t.owner_user_id IS NULL)
        OR (t.origin = 'user_upload' AND t.owner_user_id = NEW.user_id)
      )
  ) THEN
    RAISE EXCEPTION 'reach_template_unavailable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_reach_batch_template() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_reach_batch_template ON public.reel_batches;
CREATE TRIGGER enforce_reach_batch_template
  BEFORE INSERT OR UPDATE OF kind, template_id ON public.reel_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_reach_batch_template();
