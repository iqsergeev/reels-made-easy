-- Музыка автопилота «Роликов с заголовками»: трендовая автоматически, свой трек из каталога
-- Instagram или без музыки. Громкости: по умолчанию оставляем звук ролика (музыка 50, видео 100).
-- «Мой трек» хранит audio_id / title / artist выбранного трека Instagram.
-- Меняется только через set_profile_autopilot_music.
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_music_mode text NOT NULL DEFAULT 'none';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_music_keep_video_sound boolean NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_music_audio_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_music_title text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopilot_music_artist text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_music_mode_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_music_mode_check
  CHECK (autopilot_music_mode IN ('trending', 'custom', 'none'));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_music_audio_id_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_music_audio_id_check
  CHECK (autopilot_music_audio_id IS NULL OR autopilot_music_audio_id ~ '^\d{1,40}$');
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_music_title_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_music_title_check
  CHECK (autopilot_music_title IS NULL OR char_length(autopilot_music_title) BETWEEN 1 AND 200);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_autopilot_music_artist_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_autopilot_music_artist_check
  CHECK (autopilot_music_artist IS NULL OR char_length(autopilot_music_artist) BETWEEN 0 AND 200);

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
        autopilot_music_keep_video_sound = COALESCE(p_keep_video_sound, true),
        autopilot_music_audio_id = NULLIF(BTRIM(p_audio_id), ''),
        autopilot_music_title = NULLIF(BTRIM(p_title), ''),
        autopilot_music_artist = NULLIF(BTRIM(p_artist), '')
    WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_autopilot_music(text, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_autopilot_music(text, boolean, text, text, text) TO authenticated;
