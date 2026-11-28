-- Автопилот выключен по умолчанию и открывается только после трёх шагов.
--
-- Условия (все три сразу, считаются по данным, а не хранятся флагом):
--   1) экспресс-распаковка пройдена - так же, как в кабинете (expressDone в src/lib/unpack.ts):
--      завершён онбординг-чат, или в нём есть подтверждённое направление и хуки,
--      или уже есть сборки роликов, или пройдена полная распаковка;
--   2) первые ролики сделаны - есть хотя бы одна готовая сборка (reel_batches.status = 'ready',
--      кроме «Нарезки видео»);
--   3) этап оплаты достигнут - активная подписка или демо израсходовано: три подложки уже в работе
--      (queued / processing / ready), и кабинет показывает оплату вместо загрузки
--      (needsPayment в src/lib/demo-limit.ts).
--
-- profiles.gallery_autopilot: по умолчанию false (раньше true). Включить можно только через
-- set_profile_gallery_autopilot и только когда условия выполнены; триггер дополнительно не даёт
-- записать true любым другим путём (в том числе сервером).
-- Существующие профили, не выполнившие условия, выключаются (только этот флаг, данные не трогаем).
-- Аккаунты, выполнившие условия (в том числе платные), остаются как есть.
--
-- Идемпотентна.

ALTER TABLE public.profiles ALTER COLUMN gallery_autopilot SET DEFAULT false;

-- Внутренняя проверка условий. Прямого доступа у клиентов нет.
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
      ) >= 3
    );
$$;

REVOKE ALL ON FUNCTION public._autopilot_conditions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._autopilot_conditions(uuid) TO service_role;

-- Открыт ли автопилот. Человек видит только свой ответ, сервер (service_role) - любого.
CREATE OR REPLACE FUNCTION public.autopilot_unlocked(p_user uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user IS NULL THEN RETURN false; END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user THEN RETURN false; END IF;
  RETURN public._autopilot_conditions(p_user);
END;
$$;

REVOKE ALL ON FUNCTION public.autopilot_unlocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.autopilot_unlocked(uuid) TO authenticated, service_role;

-- Включение только через эту функцию и только при выполненных условиях. Выключение - всегда.
CREATE OR REPLACE FUNCTION public.set_profile_gallery_autopilot(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_enabled IS TRUE AND NOT public._autopilot_conditions(auth.uid()) THEN
    RAISE EXCEPTION 'autopilot_locked' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.profiles SET gallery_autopilot = p_enabled WHERE user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_gallery_autopilot(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_gallery_autopilot(boolean) TO authenticated;

-- Страховка на уровне таблицы: true не запишется ни одним путём, пока условия не выполнены.
CREATE OR REPLACE FUNCTION public.profiles_autopilot_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.gallery_autopilot IS TRUE
     AND (TG_OP = 'INSERT' OR OLD.gallery_autopilot IS DISTINCT FROM TRUE)
     AND NOT public._autopilot_conditions(NEW.user_id) THEN
    RAISE EXCEPTION 'autopilot_locked' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_autopilot_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_autopilot_guard ON public.profiles;
CREATE TRIGGER profiles_autopilot_guard
  BEFORE INSERT OR UPDATE OF gallery_autopilot ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_autopilot_guard();

-- Существующие профили: выключаем только тех, кто условия не выполнил.
UPDATE public.profiles p
SET gallery_autopilot = false
WHERE p.gallery_autopilot IS TRUE
  AND NOT public._autopilot_conditions(p.user_id);
