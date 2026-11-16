-- «Ваши подложки»: библиотека загруженных подложек клиента.
--
-- Каждая подложка, которую клиент загрузил (во вкладке «Охватные» или в «Роликах
-- из галереи»), сохраняется здесь, чтобы в «Охватных» её можно было выбрать снова,
-- не загружая заново. Файл остаётся там же, где лежал: приватный бакет
-- reel-source-videos, папка <user_id>/. Таблица хранит только ссылку на объект.
--
-- last_used_at - когда подложка последний раз ушла в охватный ролик: по нему
-- в кабинете по умолчанию выбрана последняя использованная.
--
-- RLS: клиент видит, добавляет и удаляет только свои строки; путь обязан лежать
-- в его папке и не в reach/ (туда кладутся служебные копии для охватных партий).
-- Обновлять клиент может только last_used_at.
--
-- Бэкфилл: прошлые подложки из reel_batch_assets, если файл ещё лежит в бакете,
-- по одной записи на файл (имя + размер), без служебных копий reach/.
--
-- Идемпотентна. На живую базу этим PR не применяется: только файл в репозитории.
-- Кабинет работает и без неё (подложки берутся из прошлых партий, как раньше).

CREATE TABLE IF NOT EXISTS public.user_backings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  object_path text NOT NULL
    CHECK (char_length(object_path) BETWEEN 1 AND 700),
  file_name text NOT NULL
    CHECK (char_length(file_name) BETWEEN 1 AND 255),
  file_size bigint NOT NULL CHECK (file_size > 0),
  content_type text NOT NULL
    CHECK (char_length(content_type) <= 100 AND content_type LIKE 'video/%'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  CONSTRAINT user_backings_user_path UNIQUE (user_id, object_path),
  CONSTRAINT user_backings_own_folder CHECK (
    split_part(object_path, '/', 1) = user_id::text
    AND position('..' IN object_path) = 0
    AND object_path NOT LIKE user_id::text || '/reach/%'
  )
);

CREATE INDEX IF NOT EXISTS user_backings_user_recent
  ON public.user_backings (user_id, last_used_at DESC NULLS LAST, created_at DESC);

ALTER TABLE public.user_backings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own backings" ON public.user_backings;
CREATE POLICY "Users read own backings"
  ON public.user_backings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users add own backings" ON public.user_backings;
CREATE POLICY "Users add own backings"
  ON public.user_backings FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users touch own backings" ON public.user_backings;
CREATE POLICY "Users touch own backings"
  ON public.user_backings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users delete own backings" ON public.user_backings;
CREATE POLICY "Users delete own backings"
  ON public.user_backings FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.user_backings FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_backings TO authenticated;
GRANT UPDATE (last_used_at) ON public.user_backings TO authenticated;
GRANT ALL ON public.user_backings TO service_role;

-- Бэкфилл из прошлых партий.
INSERT INTO public.user_backings (user_id, object_path, file_name, file_size, content_type, created_at, last_used_at)
SELECT DISTINCT ON (b.user_id, a.file_name, a.file_size)
  b.user_id,
  a.object_path,
  left(a.file_name, 255),
  a.file_size,
  a.content_type,
  a.created_at,
  (
    SELECT max(ra.created_at)
    FROM public.reel_batch_assets ra
    JOIN public.reel_batches rb ON rb.id = ra.batch_id
    WHERE rb.user_id = b.user_id
      AND rb.kind = 'reach'
      AND ra.file_name = a.file_name
      AND ra.file_size = a.file_size
  )
FROM public.reel_batch_assets a
JOIN public.reel_batches b ON b.id = a.batch_id
WHERE a.content_type LIKE 'video/%'
  AND char_length(a.content_type) <= 100
  AND a.file_size > 0
  AND char_length(a.object_path) <= 700
  AND split_part(a.object_path, '/', 1) = b.user_id::text
  AND position('..' IN a.object_path) = 0
  AND a.object_path NOT LIKE b.user_id::text || '/reach/%'
  AND EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'reel-source-videos' AND o.name = a.object_path
  )
ORDER BY b.user_id, a.file_name, a.file_size, a.created_at DESC
ON CONFLICT (user_id, object_path) DO NOTHING;
