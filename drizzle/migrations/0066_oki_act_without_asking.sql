-- Переключатель «Делать без спроса»: если включён, OKI сразу делает действие,
-- иначе сначала спрашивает. По умолчанию выключен. Пользователь меняет только
-- через set_profile_oki_act_without_asking (профиль напрямую не пишется, как в 0001).
-- Идемпотентна.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS oki_act_without_asking boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_profile_oki_act_without_asking(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET oki_act_without_asking = p_enabled WHERE user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_oki_act_without_asking(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_oki_act_without_asking(boolean) TO authenticated;
