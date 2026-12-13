-- «Память» (1.408): текст-портрет автора, который человек может править одним полем.
-- Лежит рядом с профилем «Распаковки» в public.author_profiles: пока человек ничего не сохранил,
-- портрет собирается на лету из профиля (колонка пустая), после «Сохранить» хранится как есть.
-- Пишет только сервер (service_role), владелец читает своё по уже существующей политике RLS.
-- Идемпотентна.

ALTER TABLE public.author_profiles
  ADD COLUMN IF NOT EXISTS memory_portrait text,
  ADD COLUMN IF NOT EXISTS memory_portrait_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.author_profiles
    ADD CONSTRAINT author_profiles_memory_portrait_len
    CHECK (memory_portrait IS NULL OR char_length(memory_portrait) <= 10000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
