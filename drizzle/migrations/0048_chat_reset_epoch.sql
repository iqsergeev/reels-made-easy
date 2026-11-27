-- Счётчик сбросов чата: тестовый сброс кабинета владельца очищает state и help_turns
-- и увеличивает chat_epoch. Поздняя запись хода помощника (waitUntil / опрос после
-- перезагрузки) с прежним epoch отбрасывается и не возвращает старый чат.
--
-- Идемпотентна.

ALTER TABLE public.onboarding_chats
  ADD COLUMN IF NOT EXISTS chat_epoch integer NOT NULL DEFAULT 0;

ALTER TABLE public.onboarding_chats
  DROP CONSTRAINT IF EXISTS onboarding_chats_chat_epoch_nonneg;
ALTER TABLE public.onboarding_chats
  ADD CONSTRAINT onboarding_chats_chat_epoch_nonneg CHECK (chat_epoch >= 0);
