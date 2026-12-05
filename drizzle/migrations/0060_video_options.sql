-- «Цех»: режим выхода и музыка выбираются для каждого ролика (1.183), раздела «Режимы» больше нет.
--
-- video_options - jsonb вида {"mode": "reels|feed|trial", "graduation": "SS_PERFORMANCE|MANUAL",
--   "music": "trending|none", "keepVideoSound": true}. Любое поле можно не задавать; null - у ролика
--   нет своего выбора, действуют общие значения аккаунта (profiles.instagram_reels_mode,
--   instagram_trial_graduation, autopilot_music_*), которые остаются скрытыми значениями по умолчанию
--   для автопилота и старых роликов.
--   reel_batch_assets.video_options - выбор при создании ролика в «Цехе» (по порядку = номеру sequence ролика,
--     так же, как кодовые слова);
--   reel_batch_outputs.video_options - выбор на готовом ролике (перекрывает выбор партии).
--
-- Идемпотентна.

ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS video_options jsonb;
ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS video_options jsonb;

ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_video_options_chk;
ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_video_options_chk
  CHECK (video_options IS NULL OR jsonb_typeof(video_options) = 'object');
ALTER TABLE public.reel_batch_outputs DROP CONSTRAINT IF EXISTS reel_batch_outputs_video_options_chk;
ALTER TABLE public.reel_batch_outputs ADD CONSTRAINT reel_batch_outputs_video_options_chk
  CHECK (video_options IS NULL OR jsonb_typeof(video_options) = 'object');
