-- Онбординг: хук для каждой подложки выбирается до сборки, кодовое слово
-- хранится в профиле. Воркер берёт reel_batch_assets.hook_text, если он есть.
ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS hook_text text
  CHECK (hook_text IS NULL OR char_length(hook_text) BETWEEN 1 AND 200);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS code_word text
  CHECK (code_word IS NULL OR char_length(code_word) BETWEEN 1 AND 20);

-- Профиль пользователь напрямую не меняет (0001), поэтому — функция, как set_profile_niche.
CREATE OR REPLACE FUNCTION public.set_profile_code_word(p_code_word text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_code_word IS NULL OR char_length(p_code_word) NOT BETWEEN 1 AND 20 OR p_code_word !~ '^[[:alnum:]]+$' THEN
    RAISE EXCEPTION 'Invalid code word';
  END IF;
  UPDATE public.profiles SET code_word = p_code_word WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_code_word(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_code_word(text) TO authenticated;
