-- Доступ к функциям по пользователю: user_features (флаги, которые ставит только админ/база).
--
-- reach_reels - раздел «Охватные ролики». Пока он открыт только владельцу проекта;
-- остальным во вкладке «Скоро», сервер не отдаёт базу шаблонов и не создаёт сборки,
-- а триггер на reel_batches не даёт вставить партию kind=reach без флага (в обход сервера).
-- is_admin - функции владельца в кабинете (панель теста, «Смотреть как пользователь»).
--
-- Клиент читает только свою строку и ничего не пишет: включение - SQL от postgres/service_role:
--   INSERT INTO public.user_features (user_id, reach_reels) VALUES ('<uuid>', true)
--   ON CONFLICT (user_id) DO UPDATE SET reach_reels = true, updated_at = now();
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.user_features (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_admin boolean NOT NULL DEFAULT false,
  reach_reels boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_features ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_features FROM anon, authenticated;
GRANT SELECT ON public.user_features TO authenticated;
GRANT ALL ON public.user_features TO service_role;

DROP POLICY IF EXISTS user_features_select_own ON public.user_features;
CREATE POLICY user_features_select_own ON public.user_features
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Владелец проекта (iqsergeev@gmail.com): всё как было.
INSERT INTO public.user_features (user_id, is_admin, reach_reels)
SELECT id, true, true FROM auth.users WHERE id = 'bf3afc63-afc2-436d-8a5d-2e20f56694ba'
ON CONFLICT (user_id) DO UPDATE SET is_admin = true, reach_reels = true, updated_at = now();

-- Партия kind=reach: шаблон (0020), подписка (0025) и теперь доступ к разделу.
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
    SELECT 1 FROM public.user_features f
    WHERE f.user_id = NEW.user_id AND f.reach_reels
  ) THEN
    RAISE EXCEPTION 'reach_not_available' USING ERRCODE = 'check_violation';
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
