-- OAuth 2.1 для MCP-сервера xReels (https://xreels.one/mcp): так Claude, ChatGPT и Grok подключают
-- удалённый сервер. Динамическая регистрация клиента, код авторизации с PKCE и токены, привязанные
-- к API-ключу (0070): отозвал ключ - токены перестают работать. В базе только SHA-256 кодов и токенов.
-- Таблицы доступны только service_role (сервер), клиенту не видны. Идемпотентна.

CREATE TABLE IF NOT EXISTS public.mcp_oauth_clients (
  client_id text PRIMARY KEY CHECK (char_length(client_id) BETWEEN 8 AND 80),
  client_name text NOT NULL DEFAULT '' CHECK (char_length(client_name) <= 100),
  redirect_uris text[] NOT NULL CHECK (cardinality(redirect_uris) BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mcp_oauth_codes (
  code_hash text PRIMARY KEY CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  client_id text NOT NULL REFERENCES public.mcp_oauth_clients(client_id) ON DELETE CASCADE,
  api_key_id uuid NOT NULL REFERENCES public.api_keys(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mcp_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  kind text NOT NULL CHECK (kind IN ('access', 'refresh')),
  client_id text NOT NULL REFERENCES public.mcp_oauth_clients(client_id) ON DELETE CASCADE,
  api_key_id uuid NOT NULL REFERENCES public.api_keys(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mcp_oauth_tokens_key_idx ON public.mcp_oauth_tokens (api_key_id);
CREATE INDEX IF NOT EXISTS mcp_oauth_codes_expires_idx ON public.mcp_oauth_codes (expires_at);

ALTER TABLE public.mcp_oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_oauth_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_oauth_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_oauth_clients, public.mcp_oauth_codes, public.mcp_oauth_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mcp_oauth_clients, public.mcp_oauth_codes, public.mcp_oauth_tokens TO service_role;

-- Проверка OAuth-токена доступа: токен жив и ключ не отозван; дальше тот же лимит запросов, что у ключа.
CREATE OR REPLACE FUNCTION public.mcp_authenticate_token(p_token_hash text, p_limit integer, p_window_seconds integer)
RETURNS TABLE (user_id uuid, key_id uuid, allowed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_key uuid;
BEGIN
  SELECT t.api_key_id INTO v_key FROM public.mcp_oauth_tokens t
  WHERE t.token_hash = p_token_hash AND t.kind = 'access' AND t.revoked_at IS NULL AND t.expires_at > now();
  IF v_key IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  UPDATE public.api_keys k SET
    rate_window_start = CASE
      WHEN k.rate_window_start IS NULL OR k.rate_window_start < now() - make_interval(secs => p_window_seconds) THEN now()
      ELSE k.rate_window_start END,
    rate_count = CASE
      WHEN k.rate_window_start IS NULL OR k.rate_window_start < now() - make_interval(secs => p_window_seconds) THEN 1
      ELSE k.rate_count + 1 END,
    last_used_at = now()
  WHERE k.id = v_key AND k.revoked_at IS NULL
  RETURNING k.user_id, k.id, k.rate_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.mcp_authenticate_token(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_authenticate_token(text, integer, integer) TO service_role;
