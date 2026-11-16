-- Охватные ролики: какой кусок трендового ролика заменяет подложка клиента.
-- Раньше (0016) подложка всегда шла в начало: от 0 до cut_point_sec.
-- Теперь разбор решает по каждому ролику: начало или середина.
--   insert_position  — 'start' (начало) или 'middle' (середина);
--   insert_start_sec — начало заменяемого куска (для start всегда 0);
--   insert_end_sec   — конец куска, с него начинается хвост (= cut_point_sec);
--   head_path        — начало исходника до куска (только для middle), в бакете reach-templates.
-- NULL в insert_position — шаблон разобран до этой миграции: собираем как «начало».
-- Колонки можно заполнить вручную до разбора — тогда воркер возьмёт их вместо автоматики.
-- 0018 занята PR с полем «Что получит подписчик» (0018_code_word_reward), поэтому 0019.
-- Идемпотентна. На живую базу этим PR не применяется.

ALTER TABLE public.reach_templates ADD COLUMN IF NOT EXISTS insert_position text;
ALTER TABLE public.reach_templates ADD COLUMN IF NOT EXISTS insert_start_sec numeric;
ALTER TABLE public.reach_templates ADD COLUMN IF NOT EXISTS insert_end_sec numeric;
ALTER TABLE public.reach_templates ADD COLUMN IF NOT EXISTS head_path text;

ALTER TABLE public.reach_templates DROP CONSTRAINT IF EXISTS reach_templates_insert_position_check;
ALTER TABLE public.reach_templates ADD CONSTRAINT reach_templates_insert_position_check
  CHECK (insert_position IS NULL OR insert_position IN ('start', 'middle'));

ALTER TABLE public.reach_templates DROP CONSTRAINT IF EXISTS reach_templates_insert_segment_check;
ALTER TABLE public.reach_templates ADD CONSTRAINT reach_templates_insert_segment_check
  CHECK (
    (insert_start_sec IS NULL OR insert_start_sec >= 0)
    AND (insert_end_sec IS NULL OR insert_end_sec > 0)
    AND (insert_start_sec IS NULL OR insert_end_sec IS NULL OR insert_end_sec > insert_start_sec)
  );

ALTER TABLE public.reach_templates DROP CONSTRAINT IF EXISTS reach_templates_head_path_check;
ALTER TABLE public.reach_templates ADD CONSTRAINT reach_templates_head_path_check
  CHECK (head_path IS NULL OR char_length(head_path) BETWEEN 1 AND 700);
