-- «Полная распаковка» и разнообразие музыки автопилота.
--
-- profiles.unpack_answers      - ответы анкеты (5 шагов: ты и аудитория, боли и желания,
--                                сомнения и поводы купить, конкуренты и отличия, голос);
-- profiles.unpack_profile      - разбор: позиционирование, идеальный клиент, боли, желания,
--                                возражения, поводы, живые фразы аудитории, конкуренты, отличия,
--                                тон голоса, заготовки хуков. Формат - src/lib/unpack.ts;
-- profiles.unpack_completed_at - человек подтвердил разбор («Всё верно»). Пока NULL, новые сборки
--                                и генерация хуков и сценариев в кабинете закрыты, автопилот и
--                                уже запланированные публикации работают как раньше;
-- profiles.music_recent        - последние треки автопубликации [{id, platform, at}], новые первыми:
--                                трек не повторяется подряд и среди последних роликов человека.
--
-- Писать может только сервер (service_role): у authenticated на profiles только SELECT,
-- отметку «пройдено» из браузера не поставить. Существующие строки не меняются.
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS unpack_answers jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS unpack_profile jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS unpack_completed_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS music_recent jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_unpack_answers_size;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_unpack_answers_size
  CHECK (unpack_answers IS NULL OR pg_column_size(unpack_answers) <= 20000);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_unpack_profile_size;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_unpack_profile_size
  CHECK (unpack_profile IS NULL OR pg_column_size(unpack_profile) <= 40000);
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_music_recent_shape;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_music_recent_shape
  CHECK (jsonb_typeof(music_recent) = 'array' AND pg_column_size(music_recent) <= 8000);
