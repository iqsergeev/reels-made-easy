-- Автопилот для «Роликов с заголовками»: после загрузки новых подложек
-- сервер сам собирает ролики (один хук на подложку) и ставит их в календарь.
--
-- profiles.gallery_autopilot - переключатель в блоке «Подложки для видео».
-- По умолчанию включён у всех, в том числе у уже существующих профилей.
-- Пользователь меняет его только через set_profile_gallery_autopilot
-- (профиль напрямую не пишется, как в 0001).
--
-- user_backings: статус автосборки по файлу, чтобы не собрать одну
-- подложку дважды и чтобы можно было дособрать, если запрос оборвался.
-- Уже использованные в сборке пути не берём. Свободные подложки из
-- библиотеки (в том числе загруженные раньше, со статусом NULL)
-- автопилот собирает сам, пока не заполнит слоты на сегодня и запас на завтра.
--
-- Идемпотентна.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gallery_autopilot boolean NOT NULL DEFAULT true;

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
  UPDATE public.profiles SET gallery_autopilot = p_enabled WHERE user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_gallery_autopilot(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_gallery_autopilot(boolean) TO authenticated;

ALTER TABLE public.user_backings
  ADD COLUMN IF NOT EXISTS autopilot_status text
    CHECK (autopilot_status IS NULL OR autopilot_status IN ('pending', 'running', 'done', 'skipped', 'failed')),
  ADD COLUMN IF NOT EXISTS autopilot_batch_id uuid,
  ADD COLUMN IF NOT EXISTS autopilot_error text
    CHECK (autopilot_error IS NULL OR char_length(autopilot_error) <= 500),
  ADD COLUMN IF NOT EXISTS autopilot_lang text
    CHECK (autopilot_lang IS NULL OR autopilot_lang IN ('ru', 'en')),
  ADD COLUMN IF NOT EXISTS autopilot_started_at timestamptz;

GRANT UPDATE (
  last_used_at,
  autopilot_status,
  autopilot_batch_id,
  autopilot_error,
  autopilot_lang,
  autopilot_started_at
) ON public.user_backings TO authenticated;
