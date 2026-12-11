-- «Цех»: вид текста на ролике - фон под текстом и выравнивание (1.384).
--
-- text_style - jsonb вида {"background": "none|semi|solid", "align": "left|center|right"}.
--   none - без фона, semi - полупрозрачная плашка, solid - плотная плашка.
--   null - своего выбора нет: прежний вид (плотная белая плашка; простой хук по центру, сценарные плашки у левого
--   края колонки), поэтому уже созданные заготовки и ролики не меняются.
--   workshop_drafts.text_style - выбор при создании заготовки;
--   reel_batch_assets.text_style - тот же выбор на исходнике партии, он едет вместе с роликом в сборку.
--
-- Номер 0083: следующий свободный после 0082 (workshop_resume, #513) в main. Неслитый PR #501 при ребейзе возьмёт следующий свободный номер. Идемпотентна.

ALTER TABLE public.workshop_drafts ADD COLUMN IF NOT EXISTS text_style jsonb;
ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS text_style jsonb;

ALTER TABLE public.workshop_drafts DROP CONSTRAINT IF EXISTS workshop_drafts_text_style_chk;
ALTER TABLE public.workshop_drafts ADD CONSTRAINT workshop_drafts_text_style_chk
  CHECK (
    text_style IS NULL OR (
      jsonb_typeof(text_style) = 'object'
      AND (NOT text_style ? 'background' OR text_style->>'background' IN ('none', 'semi', 'solid'))
      AND (NOT text_style ? 'align' OR text_style->>'align' IN ('left', 'center', 'right'))
    )
  );
ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_text_style_chk;
ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_text_style_chk
  CHECK (
    text_style IS NULL OR (
      jsonb_typeof(text_style) = 'object'
      AND (NOT text_style ? 'background' OR text_style->>'background' IN ('none', 'semi', 'solid'))
      AND (NOT text_style ? 'align' OR text_style->>'align' IN ('left', 'center', 'right'))
    )
  );
