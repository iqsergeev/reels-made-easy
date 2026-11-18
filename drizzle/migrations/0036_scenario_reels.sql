-- «Сценарные ролики» во вкладке «Ролики с заголовками»: на подложке длинный хук-история
-- (белая плашка, чёрный текст по центру), к ролику своя длинная подпись-история.
--
-- reel_batches.reel_style - вид роликов партии: simple (как раньше) или scenario.
-- Воркер получает его в /claim как hook_style у каждой подложки.
-- reel_batch_assets.scenario_caption - подпись, написанная вместе с хуком. Когда партия
-- собрана, сайт переносит её в reel_batch_outputs.caption (её можно поправить в карточке).
-- Кодового слова у сценарных роликов нет.
--
-- Идемпотентна.

ALTER TABLE public.reel_batches
  ADD COLUMN IF NOT EXISTS reel_style text NOT NULL DEFAULT 'simple';
ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_reel_style_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_reel_style_check
  CHECK (reel_style IN ('simple', 'scenario'));

ALTER TABLE public.reel_batch_assets
  ADD COLUMN IF NOT EXISTS scenario_caption text;
ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_scenario_caption_check;
ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_scenario_caption_check
  CHECK (scenario_caption IS NULL OR char_length(scenario_caption) <= 2200);
