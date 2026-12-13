-- Свои ключи модулей HeyGen и ElevenLabs у каждого пользователя («Модули», аватар и озвучка).
--
-- Каждый подключает свой аккаунт сервиса и платит за него сам: общего ключа сайта для этих модулей нет.
-- Ключ хранится только на сервере, зашифрованным (Supabase Vault). В таблице - id секрета и последние 4 символа
-- для маски. RLS без политик: клиент (anon и authenticated) не читает и не пишет. Функции - SECURITY DEFINER,
-- доступны только service_role. Аватары, голоса и видео берутся у сервиса по запросу, здесь их нет. Идемпотентна.

CREATE TABLE IF NOT EXISTS public.module_user_keys (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('heygen', 'elevenlabs')),
  vault_secret_id uuid NOT NULL,
  last4 text NOT NULL CHECK (char_length(last4) = 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module)
);

ALTER TABLE public.module_user_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_user_keys FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.module_key_set(p_user uuid, p_module text, p_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_old uuid;
  v_id uuid;
BEGIN
  IF p_module NOT IN ('heygen', 'elevenlabs') THEN
    RAISE EXCEPTION 'bad module';
  END IF;
  IF p_key IS NULL OR char_length(p_key) < 8 THEN
    RAISE EXCEPTION 'bad key';
  END IF;
  SELECT vault_secret_id INTO v_old FROM public.module_user_keys WHERE user_id = p_user AND module = p_module;
  IF v_old IS NOT NULL THEN
    PERFORM vault.update_secret(v_old, p_key);
    v_id := v_old;
  ELSE
    v_id := vault.create_secret(p_key, 'module_user_key:' || p_module || ':' || p_user::text, 'Module API key of a user');
  END IF;
  INSERT INTO public.module_user_keys (user_id, module, vault_secret_id, last4)
  VALUES (p_user, p_module, v_id, right(p_key, 4))
  ON CONFLICT (user_id, module) DO UPDATE
    SET vault_secret_id = EXCLUDED.vault_secret_id, last4 = EXCLUDED.last4, updated_at = now();
  RETURN right(p_key, 4);
END;
$$;

CREATE OR REPLACE FUNCTION public.module_key_get(p_user uuid, p_module text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT s.decrypted_secret
  FROM public.module_user_keys k
  JOIN vault.decrypted_secrets s ON s.id = k.vault_secret_id
  WHERE k.user_id = p_user AND k.module = p_module;
$$;

CREATE OR REPLACE FUNCTION public.module_key_delete(p_user uuid, p_module text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT vault_secret_id INTO v_id FROM public.module_user_keys WHERE user_id = p_user AND module = p_module;
  IF v_id IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM public.module_user_keys WHERE user_id = p_user AND module = p_module;
  DELETE FROM vault.secrets WHERE id = v_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.module_key_set(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.module_key_get(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.module_key_delete(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.module_key_set(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.module_key_get(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.module_key_delete(uuid, text) TO service_role;
GRANT SELECT ON public.module_user_keys TO service_role;
