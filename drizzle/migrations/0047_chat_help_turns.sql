-- Разговор с помощником в чате кабинета («Тут?», «Что в календаре?» и ответы):
-- раньше жил только в памяти вкладки и пропадал после перезагрузки.
--
-- onboarding_chats.help_turns - массив ходов [{id, at, user, section?, answer?}],
-- формат и проверка - src/lib/chat-help-turns.ts (parseHelpTurns), последние 60.
-- Пишет только сервер (service_role), как и остальную строку.
--
-- Идемпотентна.

ALTER TABLE public.onboarding_chats
  ADD COLUMN IF NOT EXISTS help_turns jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.onboarding_chats
  DROP CONSTRAINT IF EXISTS onboarding_chats_help_turns_size;
ALTER TABLE public.onboarding_chats
  ADD CONSTRAINT onboarding_chats_help_turns_size CHECK (pg_column_size(help_turns) <= 400000);
