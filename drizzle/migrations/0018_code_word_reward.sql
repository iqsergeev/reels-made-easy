-- Что получит подписчик за кодовое слово: оффер в подписи к посту
-- («Напиши «ГАЙД» в комментарии - пришлю прайс-лист»).
-- profiles.code_word_reward — значение «на все» по умолчанию.
-- reel_batch_assets.code_word_reward — своё у ролика, если режим «своё на каждый».
-- Пользователь пишет профиль только через set_profile_code_word_reward
-- (прямые UPDATE на profiles закрыты с 0001).
-- Идемпотентна. На живую базу этим PR не применяется.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS code_word_reward text
  CHECK (code_word_reward IS NULL OR char_length(code_word_reward) BETWEEN 1 AND 80);

ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS code_word_reward text
  CHECK (code_word_reward IS NULL OR char_length(code_word_reward) BETWEEN 1 AND 80);

-- p_reward = NULL или пустая строка — убрать оффер.
CREATE OR REPLACE FUNCTION public.set_profile_code_word_reward(p_reward text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  v := nullif(btrim(p_reward), '');
  IF v IS NOT NULL AND char_length(v) > 80 THEN
    RAISE EXCEPTION 'Invalid code word reward';
  END IF;
  UPDATE public.profiles SET code_word_reward = v WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_code_word_reward(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_code_word_reward(text) TO authenticated;
