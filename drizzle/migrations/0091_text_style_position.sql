-- «Цех» 1.436: позиция плашки с хуком - «Сверху / По центру / Снизу».
--
-- text_style (0083) получает необязательный ключ position: top | center | bottom.
-- Его пишет превью, воркер ставит плашку готового ролика туда же. Нет ключа - прежнее поведение
-- (середина кадра и обход лиц), поэтому старые заготовки и ролики не меняются.
-- Номер 0091: следующий свободный после 0090 (0084 зарезервирован). Идемпотентна.

ALTER TABLE public.workshop_drafts DROP CONSTRAINT IF EXISTS workshop_drafts_text_style_chk;
ALTER TABLE public.workshop_drafts ADD CONSTRAINT workshop_drafts_text_style_chk
  CHECK (
    text_style IS NULL OR (
      jsonb_typeof(text_style) = 'object'
      AND (NOT text_style ? 'background' OR text_style->>'background' IN ('none', 'semi', 'solid'))
      AND (NOT text_style ? 'align' OR text_style->>'align' IN ('left', 'center', 'right'))
      AND (NOT text_style ? 'position' OR text_style->>'position' IN ('top', 'center', 'bottom'))
    )
  );
ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_text_style_chk;
ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_text_style_chk
  CHECK (
    text_style IS NULL OR (
      jsonb_typeof(text_style) = 'object'
      AND (NOT text_style ? 'background' OR text_style->>'background' IN ('none', 'semi', 'solid'))
      AND (NOT text_style ? 'align' OR text_style->>'align' IN ('left', 'center', 'right'))
      AND (NOT text_style ? 'position' OR text_style->>'position' IN ('top', 'center', 'bottom'))
    )
  );
