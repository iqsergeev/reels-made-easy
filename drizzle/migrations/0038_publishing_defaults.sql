-- Новые значения по умолчанию у настроек рядом с «Автопилотом»:
-- автопилот включён (уже было), режим Reels - пробный с автопереносом SS_PERFORMANCE,
-- музыка автопилота - трендовая, звук ролика не оставляем.
-- Для уже существующих профилей меняем только тех, кто остался на прежних дефолтах:
-- Reels feed + SS_PERFORMANCE, музыка none + keep_video_sound true без своего трека.
-- Кто явно выбрал иначе (автопилот выключен, Reels основная лента после смены graduation
-- на MANUAL, свой трек, музыка выключена не с дефолтным keep) - не трогаем.
--
-- Идемпотентна.

ALTER TABLE public.profiles ALTER COLUMN gallery_autopilot SET DEFAULT true;
ALTER TABLE public.profiles ALTER COLUMN instagram_reels_mode SET DEFAULT 'trial';
ALTER TABLE public.profiles ALTER COLUMN instagram_trial_graduation SET DEFAULT 'SS_PERFORMANCE';
ALTER TABLE public.profiles ALTER COLUMN autopilot_music_mode SET DEFAULT 'trending';
ALTER TABLE public.profiles ALTER COLUMN autopilot_music_keep_video_sound SET DEFAULT false;

UPDATE public.profiles
  SET instagram_reels_mode = 'trial'
  WHERE instagram_reels_mode = 'feed'
    AND instagram_trial_graduation = 'SS_PERFORMANCE';

UPDATE public.profiles
  SET autopilot_music_mode = 'trending',
      autopilot_music_keep_video_sound = false
  WHERE autopilot_music_mode = 'none'
    AND autopilot_music_keep_video_sound IS TRUE
    AND autopilot_music_audio_id IS NULL;

CREATE OR REPLACE FUNCTION public.set_profile_autopilot_music(
  p_mode text,
  p_keep_video_sound boolean,
  p_audio_id text,
  p_title text,
  p_artist text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('trending', 'custom', 'none') THEN RAISE EXCEPTION 'Invalid autopilot music mode'; END IF;
  UPDATE public.profiles
    SET autopilot_music_mode = p_mode,
        autopilot_music_keep_video_sound = COALESCE(p_keep_video_sound, false),
        autopilot_music_audio_id = NULLIF(BTRIM(p_audio_id), ''),
        autopilot_music_title = NULLIF(BTRIM(p_title), ''),
        autopilot_music_artist = NULLIF(BTRIM(p_artist), '')
    WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_autopilot_music(text, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_autopilot_music(text, boolean, text, text, text) TO authenticated;
