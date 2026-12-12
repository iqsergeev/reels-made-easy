import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { insertApiKeyFor } from "./api-keys.functions";
import { authorizeParamsProblem, redirectUriMatches, redirectWith, type AuthorizeParams } from "./mcp-oauth";
import { oauthScopes } from "./mcp-scopes";

/**
 * Страница /oauth/authorize: проверка запроса клиента и выдача кода.
 * Два способа: вставить свой API-ключ xr_ или (если уже вошёл в кабинет) подтвердить -
 * тогда создаём отдельный ключ с именем клиента, его видно и можно отозвать в «Подключить MCP».
 * У такого ключа «Действия» включены сразу и есть запись в «Цех и сценарии»: можно собирать ролики без ручных настроек.
 */
const paramsSchema = z.object({
  response_type: z.string().max(40),
  client_id: z.string().max(80),
  redirect_uri: z.string().max(2000),
  code_challenge: z.string().max(200),
  code_challenge_method: z.string().max(20),
  state: z.string().max(2000).optional(),
  scope: z.string().max(400).optional(),
  resource: z.string().max(400).optional(),
});

type Checked = { ok: true; clientId: string; clientName: string } | { ok: false; error: string };

async function check(p: AuthorizeParams): Promise<Checked> {
  const problem = authorizeParamsProblem(p);
  if (problem) return { ok: false, error: problem };
  const { getOAuthClient } = await import("./mcp-oauth.server");
  const client = await getOAuthClient(p.client_id);
  if (!client) return { ok: false, error: "invalid_client" };
  if (!redirectUriMatches(client.redirect_uris, p.redirect_uri)) return { ok: false, error: "invalid_redirect_uri" };
  return { ok: true, clientId: client.client_id, clientName: client.client_name };
}

async function codeRedirect(p: AuthorizeParams, apiKeyId: string): Promise<{ ok: true; redirect: string } | { ok: false; error: string }> {
  const { issueAuthCode } = await import("./mcp-oauth.server");
  const code = await issueAuthCode({
    clientId: p.client_id,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge,
    apiKeyId,
  });
  if (!code) return { ok: false, error: "Не получилось подключить. Попробуй ещё раз." };
  return { ok: true, redirect: redirectWith(p.redirect_uri, { code, state: p.state }) };
}

/** Настройки ключа, который создаётся при подтверждении входа через OAuth. */
export const OAUTH_KEY_OPTIONS = { scopes: oauthScopes(), actionsEnabled: true } as const;

export const oauthCheckRequest = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => paramsSchema.parse(d))
  .handler(async ({ data }): Promise<Checked> => check(data));

export const oauthApproveWithKey = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => paramsSchema.extend({ apiKey: z.string().max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { apiKey, ...p } = data;
    const checked = await check(p);
    if (!checked.ok) return { ok: false as const, error: "Запрос на подключение устарел. Начни подключение заново." };
    const { findApiKey } = await import("./mcp-oauth.server");
    const key = await findApiKey(apiKey.trim());
    if (!key) return { ok: false as const, error: "Ключ не подошёл. Проверь его или создай новый в кабинете." };
    return codeRedirect(p, key.id);
  });

export const oauthApproveSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => paramsSchema.parse(d))
  .handler(async ({ data, context }) => {
    const checked = await check(data);
    if (!checked.ok) return { ok: false as const, error: "Запрос на подключение устарел. Начни подключение заново." };
    const created = await insertApiKeyFor(context.supabase, context.userId, checked.clientName || "MCP", OAUTH_KEY_OPTIONS);
    if (!created.ok) return { ok: false as const, error: created.error };
    return codeRedirect(data, created.item.id);
  });
