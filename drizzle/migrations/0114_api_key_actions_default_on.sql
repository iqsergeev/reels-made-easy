-- Новые API-ключи MCP создаются с включёнными действиями по умолчанию (1.644).
-- Меняется только значение по умолчанию для новых строк; существующие ключи не трогаем.
ALTER TABLE public.api_keys ALTER COLUMN actions_enabled SET DEFAULT true;
