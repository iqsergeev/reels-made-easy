-- «Цех» - редактор, «Библиотека» - витрина подтверждённых роликов (T-80, 1.190).
--
-- reel_batch_outputs.approved_at - когда человек нажал «Подтвердить» в «Цехе» (или ролик подтвердился сам).
--   null - ролик ждёт проверки в «Цехе»: в «Библиотеку», медиаплан и автопилот публикации он не попадает.
-- profiles.auto_approve - переключатель «Автоподтверждение» в «Цехе»: новые готовые ролики подтверждаются сами.
--
-- Текущие клиенты: все уже собранные ролики считаем подтверждёнными (они и так стояли в библиотеке/плане),
-- а у кого включён автопилот, включаем автоподтверждение, чтобы постинг не остановился.
-- Охватные ролики, нарезка и прочие не «Цеховые» партии подтверждаются сразу (в «Цехе» их нет).
--
-- Пишет approved_at только сервер (у пользователя на outputs - только SELECT). Идемпотентна.

ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS auto_approve boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  -- Разовая перенастройка: метка в комментарии колонки, чтобы повторный запуск не трогал новые ролики.
  IF coalesce(col_description('public.reel_batch_outputs'::regclass,
       (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.reel_batch_outputs'::regclass AND attname = 'approved_at')), '')
     <> 'reel approval v1' THEN
    UPDATE public.reel_batch_outputs SET approved_at = coalesce(created_at, now()) WHERE approved_at IS NULL;
    UPDATE public.profiles SET auto_approve = true WHERE gallery_autopilot = true AND auto_approve = false;
    COMMENT ON COLUMN public.reel_batch_outputs.approved_at IS 'reel approval v1';
  END IF;
END $$;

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
  SELECT p.auto_approve INTO v_auto FROM public.profiles p WHERE p.user_id = v_user;
  IF coalesce(v_auto, false) THEN
    NEW.approved_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reel_output_auto_approve() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reel_output_auto_approve ON public.reel_batch_outputs;
CREATE TRIGGER reel_output_auto_approve
  BEFORE INSERT ON public.reel_batch_outputs
  FOR EACH ROW EXECUTE FUNCTION public.reel_output_auto_approve();
