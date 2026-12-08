-- Свой сервер голоса OKI (1.351).
--
-- Адрес и токен сервера озвучки и распознавания лежат в Supabase Vault под именами
-- LOCAL_VOICE_URL и LOCAL_VOICE_TOKEN (значения кладутся отдельно, не в миграции).
-- Функция ниже - SECURITY DEFINER, доступна только service_role; клиент (anon, authenticated) её не вызывает.
-- Идемпотентна, данные пользователей не трогает.

CREATE OR REPLACE FUNCTION public.oki_local_voice_config()
RETURNS TABLE (url text, token text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT
    (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.name = 'LOCAL_VOICE_URL' ORDER BY s.created_at DESC LIMIT 1),
    (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.name = 'LOCAL_VOICE_TOKEN' ORDER BY s.created_at DESC LIMIT 1);
$$;

REVOKE ALL ON FUNCTION public.oki_local_voice_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.oki_local_voice_config() TO service_role;
