-- «Цех»: заготовки роликов, которые ещё не собраны.
--
-- Заготовка - подложка из «Твоих подложек» (файл в reel-source-videos/<user_id>/)
-- плюс текст на видео, описание (подпись к посту), кодовое слово и то, что получит
-- подписчик. Текст ещё не наложен на видео. «Собрать ролик» ставит заготовку в обычную
-- очередь сборки (reel_batches / reel_batch_assets, тот же воркер), готовый ролик
-- попадает в «Библиотеку». Кодовое слово уходит в reel_batch_assets.code_word, откуда
-- его, как и раньше, берут боты «Кодовых слов» (use_workshop_words).
--
-- status: draft - ждёт сборки, building - в очереди или монтируется (batch_id),
--         built - ролик готов (built_at).
-- Пишет только сервер (service_role) после проверки владельца, владелец читает.
-- Автопилот и оплата эту таблицу не читают.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.workshop_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  object_path text NOT NULL CHECK (char_length(object_path) BETWEEN 1 AND 700),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  file_size bigint NOT NULL CHECK (file_size > 0),
  content_type text NOT NULL CHECK (char_length(content_type) <= 100),
  hook_text text NOT NULL DEFAULT '' CHECK (char_length(hook_text) <= 300),
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  code_word text NOT NULL DEFAULT '' CHECK (char_length(code_word) <= 40),
  code_word_reward text NOT NULL DEFAULT '' CHECK (char_length(code_word_reward) <= 160),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'building', 'built')),
  batch_id uuid REFERENCES public.reel_batches (id) ON DELETE SET NULL,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 300),
  built_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workshop_drafts_own_folder CHECK (
    split_part(object_path, '/', 1) = user_id::text
    AND position('..' IN object_path) = 0
  )
);
CREATE INDEX IF NOT EXISTS workshop_drafts_user_idx ON public.workshop_drafts (user_id, status, created_at);
CREATE INDEX IF NOT EXISTS workshop_drafts_batch_idx ON public.workshop_drafts (batch_id) WHERE batch_id IS NOT NULL;

ALTER TABLE public.workshop_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workshop_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workshop_drafts TO authenticated;
GRANT ALL ON public.workshop_drafts TO service_role;
DROP POLICY IF EXISTS workshop_drafts_select_own ON public.workshop_drafts;
CREATE POLICY workshop_drafts_select_own ON public.workshop_drafts
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
