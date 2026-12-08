-- Свой ключ Zernio у каждого пользователя (1.350).
--
-- Владелец (user_features.is_admin) работает через общий ключ сайта. Остальные вставляют свой ключ
-- в модуле Zernio и платят за Zernio сами. Ключ хранится только на сервере, зашифрованным (Supabase Vault).
-- В таблице - лишь id секрета и последние 4 символа для показа маски. Таблица закрыта RLS без политик:
-- клиент (anon и authenticated) не читает и не пишет. Функции ниже - SECURITY DEFINER, доступны только service_role.
-- Профили «reels-<id>» в общем аккаунте и данные пользователей миграция не трогает. Идемпотентна.

CREATE TABLE IF NOT EXISTS public.zernio_user_keys (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  vault_secret_id uuid NOT NULL,
  last4 text NOT NULL CHECK (char_length(last4) = 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.zernio_user_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zernio_user_keys FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.zernio_key_set(p_user uuid, p_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_old uuid;
  v_id uuid;
BEGIN
  IF p_key IS NULL OR char_length(p_key) < 8 THEN
    RAISE EXCEPTION 'bad key';
  END IF;
  SELECT vault_secret_id INTO v_old FROM public.zernio_user_keys WHERE user_id = p_user;
  IF v_old IS NOT NULL THEN
    PERFORM vault.update_secret(v_old, p_key);
    v_id := v_old;
  ELSE
    v_id := vault.create_secret(p_key, 'zernio_user_key:' || p_user::text, 'Zernio API key of a user');
  END IF;
  INSERT INTO public.zernio_user_keys (user_id, vault_secret_id, last4)
  VALUES (p_user, v_id, right(p_key, 4))
  ON CONFLICT (user_id) DO UPDATE
    SET vault_secret_id = EXCLUDED.vault_secret_id, last4 = EXCLUDED.last4, updated_at = now();
  RETURN right(p_key, 4);
END;
$$;

CREATE OR REPLACE FUNCTION public.zernio_key_get(p_user uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT s.decrypted_secret
  FROM public.zernio_user_keys k
  JOIN vault.decrypted_secrets s ON s.id = k.vault_secret_id
  WHERE k.user_id = p_user;
$$;

CREATE OR REPLACE FUNCTION public.zernio_key_delete(p_user uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT vault_secret_id INTO v_id FROM public.zernio_user_keys WHERE user_id = p_user;
  IF v_id IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM public.zernio_user_keys WHERE user_id = p_user;
  DELETE FROM vault.secrets WHERE id = v_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.zernio_key_set(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.zernio_key_get(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.zernio_key_delete(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zernio_key_set(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.zernio_key_get(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.zernio_key_delete(uuid) TO service_role;
