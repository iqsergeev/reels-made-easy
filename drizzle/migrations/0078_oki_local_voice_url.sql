-- Самообновление адреса своего сервера голоса OKI (1.352).
-- Сайт (service_role) записывает адрес туннеля в Vault под именем LOCAL_VOICE_URL. Клиенту функция недоступна.
-- Идемпотентна, данные пользователей не трогает.

CREATE OR REPLACE FUNCTION public.oki_local_voice_set_url(p_url text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_url IS NULL OR p_url !~ '^https://[a-z0-9.-]+$' THEN
    RAISE EXCEPTION 'bad url';
  END IF;
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'LOCAL_VOICE_URL' ORDER BY created_at DESC LIMIT 1;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(p_url, 'LOCAL_VOICE_URL', 'OKI local voice server URL');
  ELSE
    PERFORM vault.update_secret(v_id, p_url);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.oki_local_voice_set_url(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.oki_local_voice_set_url(text) TO service_role;
