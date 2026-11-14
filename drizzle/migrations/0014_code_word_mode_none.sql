-- Режим «без кодового слова» (none) для profiles.code_word_mode.
-- В 0013 колонка ограничена CHECK (single, per_reel) и функция
-- set_profile_code_word_mode принимает только эти два значения,
-- поэтому без этой миграции режим none в базу не сохранить.
-- Идемпотентна: можно применить повторно.

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_code_word_mode_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_code_word_mode_check
  CHECK (code_word_mode IN ('single', 'per_reel', 'none'));

CREATE OR REPLACE FUNCTION public.set_profile_code_word_mode(p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('single', 'per_reel', 'none') THEN RAISE EXCEPTION 'Invalid code word mode'; END IF;
  UPDATE public.profiles SET code_word_mode = p_mode WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_code_word_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_code_word_mode(text) TO authenticated;
