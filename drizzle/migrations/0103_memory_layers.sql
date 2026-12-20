-- «Моя память» в трёх слоях: факты, голос, истории удачных роликов.
-- Старый портрет memory_portrait не удаляется и не переписывается этой миграцией.
-- Пока колонок нет, кабинет показывает слои, собранные из сохранённого портрета.
-- Идемпотентна. На продакшене применять только после одобрения владельца.

ALTER TABLE public.author_profiles
  ADD COLUMN IF NOT EXISTS memory_facts text,
  ADD COLUMN IF NOT EXISTS memory_voice text,
  ADD COLUMN IF NOT EXISTS memory_stories text;

DO $$ BEGIN
  ALTER TABLE public.author_profiles
    ADD CONSTRAINT author_profiles_memory_facts_len
    CHECK (memory_facts IS NULL OR char_length(memory_facts) <= 4000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.author_profiles
    ADD CONSTRAINT author_profiles_memory_voice_len
    CHECK (memory_voice IS NULL OR char_length(memory_voice) <= 4000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.author_profiles
    ADD CONSTRAINT author_profiles_memory_stories_len
    CHECK (memory_stories IS NULL OR char_length(memory_stories) <= 4000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
