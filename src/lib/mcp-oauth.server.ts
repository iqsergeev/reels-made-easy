import { mcpManifestJson } from "@/lib/product-facts";
/**
 * OAuth 2.1 для MCP: эндпоинты discovery, регистрации клиента и выдачи токенов, плюс проверка токена.
 * Только сервер (service_role, миграция 0071). Коды и токены в базе - только SHA-256; сами значения
 * уходят клиенту один раз и в логи не пишутся.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { MCP_RATE_LIMIT, MCP_RATE_WINDOW_SECONDS, hashApiKey, looksLikeApiKey } from "./api-keys";
import {
  ACCESS_TOKEN_PREFIX,
  ACCESS_TTL_SECONDS,
  CLIENT_PREFIX,
  CODE_PREFIX,
  CODE_TTL_SECONDS,
  OAUTH_SCOPE,
  REFRESH_TOKEN_PREFIX,
  REFRESH_TTL_SECONDS,
  authorizationServerMetadata,
  isAllowedRedirectUri,
  protectedResourceMetadata,
  randomToken,
  redirectUriMatches,
  sha256Hex,
  verifyPkce,
} from "./mcp-oauth";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...CORS,
      ...extra,
    },
  });
}

const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status);

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/* ---------- discovery ---------- */

/** /.well-known/*: метаданные защищённого ресурса и сервера авторизации (и варианты с суффиксом /mcp). */
export function handleWellKnown(request: Request): Response {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(path))
    return json(protectedResourceMetadata());
  if (/^\/\.well-known\/(oauth-authorization-server|openid-configuration)(\/mcp)?$/.test(path)) {
    return json(authorizationServerMetadata());
  }
  // Манифест MCP-сервера для ИИ-агентов: адрес, авторизация и список инструментов.
  if (path === "/.well-known/mcp.json" || path === "/.well-known/mcp") {
    return json(mcpManifestJson());
  }
  // Подтверждение владения доменом xreels.one для официального реестра MCP (HTTP-проверка).
  if (path === "/.well-known/mcp-registry-auth") {
    return new Response(MCP_REGISTRY_AUTH + "\n", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...CORS },
    });
  }
  // Каталог ИИ-сервисов домена и карточка MCP-сервера (SEP-2127) для каталогов MCP.
  if (path === "/.well-known/ai-catalog.json") {
    return card(aiCatalogJson(), "application/ai-catalog+json");
  }
  if (path === "/.well-known/mcp/server-card.json" || path === "/.well-known/mcp/server-card") {
    return card(mcpServerCardJson(), "application/mcp-server-card+json");
  }
  return new Response("Not found", { status: 404, headers: CORS });
}

/** Публичный ключ Ed25519 для публикации one.xreels/xreels в реестре MCP. Приватный ключ хранится отдельно. */
export const MCP_REGISTRY_AUTH = "v=MCPv1; k=ed25519; p=H6pM1qrsTM8vVTphwivhDK5np9HbQSuFNpgcJrAgTJQ=";

const MCP_REGISTRY_DESCRIPTION =
  "Create Reels and Shorts: hooks, reel builds, media plan, scheduled posting, voiceover and voices.";

function card(body: unknown, type: string): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status: 200,
    headers: { "content-type": type + "; charset=utf-8", "cache-control": "public, max-age=3600", ...CORS },
  });
}

export function mcpServerCardJson() {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
    name: "one.xreels/xreels",
    version: "1.0.0",
    title: "xReels",
    description: MCP_REGISTRY_DESCRIPTION,
    websiteUrl: "https://xreels.one/ai",
    icons: [
      { src: "https://xreels.one/favicon-512.png", mimeType: "image/png", sizes: ["512x512"] },
      { src: "https://xreels.one/favicon-192.png", mimeType: "image/png", sizes: ["192x192"] },
    ],
    remotes: [
      {
        type: "streamable-http",
        url: "https://xreels.one/mcp",
        supportedProtocolVersions: ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"],
      },
    ],
  };
}

export function aiCatalogJson() {
  return {
    specVersion: "1.0",
    host: { displayName: "xReels", identifier: "xreels.one", url: "https://xreels.one/" },
    entries: [
      {
        identifier: "urn:air:xreels.one:mcp:xreels",
        type: "application/mcp-server-card+json",
        url: "https://xreels.one/.well-known/mcp/server-card.json",
        displayName: "xReels",
        description: MCP_REGISTRY_DESCRIPTION,
      },
    ],
  };
}

/* ---------- клиенты ---------- */

export type OAuthClient = { client_id: string; client_name: string; redirect_uris: string[] };

export async function getOAuthClient(clientId: string): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 80) return null;
  const { data, error } = await (
    await admin()
  )
    .from("mcp_oauth_clients")
    .select("client_id, client_name, redirect_uris")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) {
    console.error("oauth client lookup failed", error.code ?? "error");
    return null;
  }
  return (data as OAuthClient | null) ?? null;
}

/** POST /oauth/register - динамическая регистрация (RFC 7591), только публичные клиенты с PKCE. */
export async function handleRegister(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return oauthError("invalid_request", "Use POST", 405);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return oauthError("invalid_client_metadata", "Body must be JSON");
  }
  const uris = Array.isArray(body["redirect_uris"])
    ? body["redirect_uris"].filter((u): u is string => typeof u === "string")
    : [];
  if (!uris.length || uris.length > 10 || !uris.every(isAllowedRedirectUri)) {
    return oauthError("invalid_redirect_uri", "redirect_uris must be https (or http on localhost)");
  }
  const name = (typeof body["client_name"] === "string" ? body["client_name"] : "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const clientId = randomToken(CLIENT_PREFIX);
  const { error } = await (
    await admin()
  )
    .from("mcp_oauth_clients")
    .insert({ client_id: clientId, client_name: name, redirect_uris: uris });
  if (error) {
    console.error("oauth register failed", error.code ?? "error");
    return oauthError("server_error", "Try again later", 503);
  }
  return json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name || undefined,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: OAUTH_SCOPE,
    },
    201,
  );
}

/* ---------- ключи и коды ---------- */

/** Живой API-ключ по его значению: id и владелец; иначе null. */
export async function findApiKey(rawKey: string): Promise<{ id: string; userId: string } | null> {
  if (!looksLikeApiKey(rawKey)) return null;
  const { data, error } = await (
    await admin()
  )
    .from("api_keys")
    .select("id, user_id")
    .eq("key_hash", await hashApiKey(rawKey))
    .is("revoked_at", null)
    .maybeSingle();
  if (error) {
    console.error("oauth key lookup failed", error.code ?? "error");
    return null;
  }
  const row = data as { id: string; user_id: string } | null;
  return row ? { id: row.id, userId: row.user_id } : null;
}

export async function issueAuthCode(args: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  apiKeyId: string;
}): Promise<string | null> {
  const code = randomToken(CODE_PREFIX);
  const { error } = await (await admin()).from("mcp_oauth_codes").insert({
    code_hash: await sha256Hex(code),
    client_id: args.clientId,
    api_key_id: args.apiKeyId,
    redirect_uri: args.redirectUri,
    code_challenge: args.codeChallenge,
    expires_at: new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString(),
  });
  if (error) {
    console.error("oauth code insert failed", error.code ?? "error");
    return null;
  }
  return code;
}

/* ---------- токены ---------- */

async function issueTokens(
  db: SupabaseClient,
  clientId: string,
  apiKeyId: string,
): Promise<Response> {
  const access = randomToken(ACCESS_TOKEN_PREFIX);
  const refresh = randomToken(REFRESH_TOKEN_PREFIX);
  const now = Date.now();
  const { error } = await db.from("mcp_oauth_tokens").insert([
    {
      token_hash: await sha256Hex(access),
      kind: "access",
      client_id: clientId,
      api_key_id: apiKeyId,
      expires_at: new Date(now + ACCESS_TTL_SECONDS * 1000).toISOString(),
    },
    {
      token_hash: await sha256Hex(refresh),
      kind: "refresh",
      client_id: clientId,
      api_key_id: apiKeyId,
      expires_at: new Date(now + REFRESH_TTL_SECONDS * 1000).toISOString(),
    },
  ]);
  if (error) {
    console.error("oauth token insert failed", error.code ?? "error");
    return oauthError("server_error", "Try again later", 503);
  }
  return json({
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_SECONDS,
    refresh_token: refresh,
    scope: OAUTH_SCOPE,
  });
}

async function readForm(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [k, v] of Object.entries(body ?? {})) if (typeof v === "string") out[k] = v;
    return out;
  }
  const params = new URLSearchParams(await request.text());
  params.forEach((v, k) => (out[k] = v));
  return out;
}

async function keyAlive(db: SupabaseClient, apiKeyId: string): Promise<boolean> {
  const { data } = await db
    .from("api_keys")
    .select("id")
    .eq("id", apiKeyId)
    .is("revoked_at", null)
    .maybeSingle();
  return Boolean(data);
}

/** POST /oauth/token: authorization_code (PKCE) и refresh_token (с ротацией). */
export async function handleToken(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return oauthError("invalid_request", "Use POST", 405);
  const form = await readForm(request);
  const db = await admin();
  const now = new Date().toISOString();

  if (form["grant_type"] === "authorization_code") {
    const { code, code_verifier: verifier, redirect_uri: redirectUri, client_id: clientId } = form;
    if (!code || !verifier || !clientId)
      return oauthError("invalid_request", "code, code_verifier and client_id are required");
    const { data, error } = await db
      .from("mcp_oauth_codes")
      .update({ used_at: now })
      .eq("code_hash", await sha256Hex(code))
      .is("used_at", null)
      .gt("expires_at", now)
      .select("client_id, api_key_id, redirect_uri, code_challenge")
      .maybeSingle();
    if (error) {
      console.error("oauth code redeem failed", error.code ?? "error");
      return oauthError("server_error", "Try again later", 503);
    }
    const row = data as {
      client_id: string;
      api_key_id: string;
      redirect_uri: string;
      code_challenge: string;
    } | null;
    if (!row || row.client_id !== clientId)
      return oauthError("invalid_grant", "Code is invalid or expired");
    if (redirectUri && redirectUri !== row.redirect_uri)
      return oauthError("invalid_grant", "redirect_uri mismatch");
    if (!(await verifyPkce(verifier, row.code_challenge)))
      return oauthError("invalid_grant", "PKCE check failed");
    if (!(await keyAlive(db, row.api_key_id)))
      return oauthError("invalid_grant", "API key was revoked");
    return issueTokens(db, row.client_id, row.api_key_id);
  }

  if (form["grant_type"] === "refresh_token") {
    const { refresh_token: refresh, client_id: clientId } = form;
    if (!refresh) return oauthError("invalid_request", "refresh_token is required");
    const { data, error } = await db
      .from("mcp_oauth_tokens")
      .update({ revoked_at: now })
      .eq("token_hash", await sha256Hex(refresh))
      .eq("kind", "refresh")
      .is("revoked_at", null)
      .gt("expires_at", now)
      .select("client_id, api_key_id")
      .maybeSingle();
    if (error) {
      console.error("oauth refresh failed", error.code ?? "error");
      return oauthError("server_error", "Try again later", 503);
    }
    const row = data as { client_id: string; api_key_id: string } | null;
    if (!row || (clientId && clientId !== row.client_id))
      return oauthError("invalid_grant", "Refresh token is invalid or expired");
    if (!(await keyAlive(db, row.api_key_id)))
      return oauthError("invalid_grant", "API key was revoked");
    return issueTokens(db, row.client_id, row.api_key_id);
  }

  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token");
}

/** Проверка токена доступа xro_ для MCP: тот же лимит запросов, что у ключа. */
export async function authenticateAccessToken(
  token: string,
): Promise<{ ok: true; userId: string; keyId: string } | { ok: false; status: 401 | 429 | 503 }> {
  const { data, error } = await (
    await admin()
  ).rpc("mcp_authenticate_token", {
    p_token_hash: await sha256Hex(token),
    p_limit: MCP_RATE_LIMIT,
    p_window_seconds: MCP_RATE_WINDOW_SECONDS,
  });
  if (error) {
    console.error("mcp token auth failed", error.code ?? "error");
    return { ok: false, status: 503 };
  }
  const row = (Array.isArray(data) ? data[0] : data) as {
    user_id?: string;
    key_id?: string;
    allowed?: boolean;
  } | null;
  if (!row?.user_id || !row.key_id) return { ok: false, status: 401 };
  if (!row.allowed) return { ok: false, status: 429 };
  return { ok: true, userId: row.user_id, keyId: row.key_id };
}

export { redirectUriMatches };
