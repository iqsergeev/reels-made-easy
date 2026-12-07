-- Статус подключения MCP по каждому клиенту отдельно (1.325).
-- Раньше раздел «Подключить MCP» показывал «Подключено» на всех вкладках (Claude, ChatGPT,
-- Claude Code, Grok), если хотя бы один ключ пользователя хоть раз использовался (api_keys.last_used_at).
-- Теперь сервер /mcp запоминает, какой клиент обращался: по OAuth-клиенту токена xro_ (имя и redirect),
-- по clientInfo из initialize и по User-Agent. Пишем только service_role; пользователь читает свои строки.
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.mcp_client_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client text NOT NULL CHECK (client IN ('claude', 'chatgpt', 'claudecode', 'grok', 'other')),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  oauth boolean NOT NULL DEFAULT false,
  detected_by text NOT NULL DEFAULT '' CHECK (char_length(detected_by) <= 40),
  requests integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, client)
);

ALTER TABLE public.mcp_client_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_client_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mcp_client_usage TO authenticated;
GRANT ALL ON public.mcp_client_usage TO service_role;

DROP POLICY IF EXISTS "mcp_client_usage_select_own" ON public.mcp_client_usage;
CREATE POLICY "mcp_client_usage_select_own" ON public.mcp_client_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Задним числом: реальные обращения через OAuth-вход xReels по живому ключу.
-- Клиент определяется по redirect_uri OAuth-клиента, затем по его имени.
INSERT INTO public.mcp_client_usage (user_id, client, first_seen_at, last_seen_at, oauth, detected_by, requests)
SELECT x.user_id, x.client, min(x.token_at), max(x.last_used_at), true, 'backfill-oauth', 0
FROM (
  SELECT k.user_id, k.last_used_at, t.created_at AS token_at,
    CASE
      WHEN EXISTS (SELECT 1 FROM unnest(c.redirect_uris) r WHERE r ~* '^https?://([a-z0-9-]+\.)*grok\.com/') OR c.client_name ~* 'grok' THEN 'grok'
      WHEN EXISTS (SELECT 1 FROM unnest(c.redirect_uris) r WHERE r ~* '^https?://([a-z0-9-]+\.)*(openai|chatgpt)\.com/') OR c.client_name ~* 'chatgpt|openai' THEN 'chatgpt'
      WHEN c.client_name ~* 'claude[ _-]?code' THEN 'claudecode'
      WHEN EXISTS (SELECT 1 FROM unnest(c.redirect_uris) r WHERE r ~* '^https?://([a-z0-9-]+\.)*(claude\.ai|claude\.com|anthropic\.com)/') OR c.client_name ~* 'claude' THEN 'claude'
      ELSE 'other'
    END AS client
  FROM public.mcp_oauth_tokens t
  JOIN public.api_keys k ON k.id = t.api_key_id
  JOIN public.mcp_oauth_clients c ON c.client_id = t.client_id
  WHERE k.revoked_at IS NULL AND k.last_used_at IS NOT NULL
) x
GROUP BY x.user_id, x.client
ON CONFLICT (user_id, client) DO UPDATE SET
  last_seen_at = GREATEST(public.mcp_client_usage.last_seen_at, EXCLUDED.last_seen_at),
  first_seen_at = LEAST(public.mcp_client_usage.first_seen_at, EXCLUDED.first_seen_at);
