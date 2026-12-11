-- Переключатель «Действия» у API-ключей MCP (1.368).
-- actions_enabled: разрешает ключу инструменты с действиями (сборка, хуки, генерация, запись).
-- Действие проходит, только если включены действия у ключа И есть право записи на раздел (scopes).
-- Все ключи, созданные до этой миграции, получают включённые действия; у новых по умолчанию выключено.
-- Повторяемая: колонку добавляем один раз, поэтому повторный запуск не включит действия ключам,
-- которые владелец потом выключил вручную.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'api_keys' AND column_name = 'actions_enabled'
  ) THEN
    ALTER TABLE public.api_keys ADD COLUMN actions_enabled boolean NOT NULL DEFAULT true;
    ALTER TABLE public.api_keys ALTER COLUMN actions_enabled SET DEFAULT false;
  END IF;
END $$;

GRANT SELECT (actions_enabled) ON public.api_keys TO authenticated;
GRANT INSERT (actions_enabled) ON public.api_keys TO authenticated;
GRANT UPDATE (actions_enabled) ON public.api_keys TO authenticated;
