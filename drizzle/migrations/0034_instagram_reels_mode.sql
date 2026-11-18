-- Режим публикации Reels в Instagram: основная лента (feed) или пробный ролик (trial, Instagram Trial Reels).
-- Пробный ролик сначала показывается только тем, кто не подписан; в профиле и ленте подписчиков его нет.
-- instagram_trial_graduation - что делать с пробным роликом потом: SS_PERFORMANCE - Instagram сам
-- переносит в основную ленту, если ролик зашёл; MANUAL - человек переносит сам в приложении.
-- Уходит в Zernio как platformSpecificData.trialParams.graduationStrategy.
-- Меняется только через set_profile_instagram_reels_mode.
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS instagram_reels_mode text NOT NULL DEFAULT 'feed';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS instagram_trial_graduation text NOT NULL DEFAULT 'SS_PERFORMANCE';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_instagram_reels_mode_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_instagram_reels_mode_check
  CHECK (instagram_reels_mode IN ('feed', 'trial'));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_instagram_trial_graduation_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_instagram_trial_graduation_check
  CHECK (instagram_trial_graduation IN ('MANUAL', 'SS_PERFORMANCE'));

CREATE OR REPLACE FUNCTION public.set_profile_instagram_reels_mode(p_mode text, p_graduation text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('feed', 'trial') THEN RAISE EXCEPTION 'Invalid reels mode'; END IF;
  IF p_graduation IS NULL OR p_graduation NOT IN ('MANUAL', 'SS_PERFORMANCE') THEN RAISE EXCEPTION 'Invalid trial graduation'; END IF;
  UPDATE public.profiles
    SET instagram_reels_mode = p_mode, instagram_trial_graduation = p_graduation
    WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_instagram_reels_mode(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_instagram_reels_mode(text, text) TO authenticated;
