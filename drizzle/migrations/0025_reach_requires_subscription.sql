-- Охватные ролики - только в подписке. Без активной подписки база шаблонов видна,
-- но новую партию kind=reach создать нельзя: ни через createReachBatches (сервер
-- отвечает «нужна подписка»), ни прямой вставкой в reel_batches (политика INSERT
-- проверяет только user_id). Демо «Роликов из галереи» это не трогает: только kind=reach.
--
-- Проверка шаблона из 0020 остаётся как была. Подписка проверяется только на INSERT:
-- уже созданные партии (и их обновления воркером) не задеваем.
-- Подписка активна так же, как в hasActiveSubscription(): status = 'active' и срок в будущем.
-- Идемпотентна.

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
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = NEW.user_id
      AND p.subscription_status = 'active'
      AND p.subscription_expires_at IS NOT NULL
      AND p.subscription_expires_at > now()
  ) THEN
    RAISE EXCEPTION 'reach_subscription_required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_reach_batch_template() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_reach_batch_template ON public.reel_batches;
CREATE TRIGGER enforce_reach_batch_template
  BEFORE INSERT OR UPDATE OF kind, template_id ON public.reel_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_reach_batch_template();
