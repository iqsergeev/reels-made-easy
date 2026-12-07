-- API-ключи для MCP-сервера xReels (https://xreels.one/mcp). Ключ показываем один раз:
-- в базе только SHA-256 (key_hash) и видимый префикс. Владелец видит и отзывает только свои ключи,
-- хеш и счётчик лимита клиенту не видны (права по колонкам). Проверку ключа и лимит запросов
-- делает функция mcp_authenticate, её может вызвать только service_role. Идемпотентна.

CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 60),
  prefix text NOT NULL CHECK (char_length(prefix) BETWEEN 6 AND 24),
  key_hash text NOT NULL UNIQUE CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  rate_window_start timestamptz,
  rate_count integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS api_keys_user_created_idx ON public.api_keys (user_id, created_at DESC);

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.api_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, user_id, name, prefix, created_at, last_used_at, revoked_at) ON public.api_keys TO authenticated;
GRANT INSERT (user_id, name, prefix, key_hash) ON public.api_keys TO authenticated;
GRANT UPDATE (revoked_at) ON public.api_keys TO authenticated;
GRANT ALL ON public.api_keys TO service_role;

DROP POLICY IF EXISTS "api_keys_select_own" ON public.api_keys;
CREATE POLICY "api_keys_select_own" ON public.api_keys
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "api_keys_insert_own" ON public.api_keys;
CREATE POLICY "api_keys_insert_own" ON public.api_keys
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "api_keys_update_own" ON public.api_keys;
CREATE POLICY "api_keys_update_own" ON public.api_keys
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Проверка ключа по хешу и лимит запросов на ключ (фиксированное окно), атомарно под блокировкой строки.
CREATE OR REPLACE FUNCTION public.mcp_authenticate(p_key_hash text, p_limit integer, p_window_seconds integer)
RETURNS TABLE (user_id uuid, key_id uuid, allowed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  UPDATE public.api_keys k SET
    rate_window_start = CASE
      WHEN k.rate_window_start IS NULL OR k.rate_window_start < now() - make_interval(secs => p_window_seconds) THEN now()
      ELSE k.rate_window_start END,
    rate_count = CASE
      WHEN k.rate_window_start IS NULL OR k.rate_window_start < now() - make_interval(secs => p_window_seconds) THEN 1
      ELSE k.rate_count + 1 END,
    last_used_at = now()
  WHERE k.key_hash = p_key_hash AND k.revoked_at IS NULL
  RETURNING k.user_id, k.id, k.rate_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.mcp_authenticate(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_authenticate(text, integer, integer) TO service_role;
