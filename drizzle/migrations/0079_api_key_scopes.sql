-- Права API-ключей MCP по разделам и срок действия (1.365+).
-- scopes: { "profile": { "read": true, "write": false }, ... } по разделам xReels; null - ключ до этой
-- миграции, работает как раньше (все разделы). expires_at: после этой даты ключ не принимается.
-- Хеш по-прежнему не виден клиенту; владелец задаёт права и срок только при создании ключа.
-- Идемпотентна, существующие ключи не меняет.

ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS scopes jsonb;
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS expires_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_keys_scopes_object') THEN
    ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_scopes_object
      CHECK (scopes IS NULL OR (jsonb_typeof(scopes) = 'object' AND octet_length(scopes::text) <= 2000));
  END IF;
END $$;

GRANT SELECT (scopes, expires_at) ON public.api_keys TO authenticated;
GRANT INSERT (scopes, expires_at) ON public.api_keys TO authenticated;
