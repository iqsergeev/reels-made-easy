-- Какие ролики собирает автопилот: simple («Простые»), scenario («Сценарные»)
-- или alternate («Чередовать», по умолчанию). Чередование - по кругу на пользователя:
-- autopilot_reel_type_last хранит вид последней сборки автопилота, пишет только сервер.
-- Выбор меняется только через set_profile_autopilot_reel_type.
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_reel_type text NOT NULL DEFAULT 'alternate';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_reel_type_last text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_reel_type_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_reel_type_check
  CHECK (autopilot_reel_type IN ('simple', 'scenario', 'alternate'));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_reel_type_last_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_reel_type_last_check
  CHECK (autopilot_reel_type_last IS NULL OR autopilot_reel_type_last IN ('simple', 'scenario'));

CREATE OR REPLACE FUNCTION public.set_profile_autopilot_reel_type(p_type text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_type IS NULL OR p_type NOT IN ('simple', 'scenario', 'alternate') THEN RAISE EXCEPTION 'Invalid autopilot reel type'; END IF;
  UPDATE public.profiles SET autopilot_reel_type = p_type WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_autopilot_reel_type(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_autopilot_reel_type(text) TO authenticated;
