/**
 * OAuth 2.1 для MCP-сервера xReels: чистые функции (браузер, воркер, тесты).
 * Claude, ChatGPT и Grok подключают удалённый MCP через OAuth: discovery (RFC 9728 и RFC 8414),
 * динамическая регистрация клиента (RFC 7591), код авторизации с PKCE S256. Токен привязан к API-ключу.
 * Bearer xr_ напрямую продолжает работать (Claude Code и другие клиенты с заголовком).
 */
import { MCP_SERVER_URL } from "./api-keys";

export const OAUTH_ISSUER = "https://xreels.one";
export const OAUTH_AUTHORIZE_URL = `${OAUTH_ISSUER}/oauth/authorize`;
export const OAUTH_TOKEN_URL = `${OAUTH_ISSUER}/oauth/token`;
export const OAUTH_REGISTER_URL = `${OAUTH_ISSUER}/oauth/register`;
export const PROTECTED_RESOURCE_METADATA_URL = `${OAUTH_ISSUER}/.well-known/oauth-protected-resource`;
export const OAUTH_SCOPE = "mcp";

export const ACCESS_TOKEN_PREFIX = "xro_";
export const REFRESH_TOKEN_PREFIX = "xrr_";
export const CODE_PREFIX = "xrc_";
export const CLIENT_PREFIX = "xrcl_";
/** Срок жизни: код 5 минут, токен доступа сутки, токен обновления 90 дней (с ротацией). */
export const CODE_TTL_SECONDS = 300;
export const ACCESS_TTL_SECONDS = 24 * 3600;
export const REFRESH_TTL_SECONDS = 90 * 24 * 3600;

const TOKEN_RE = /^xro_[A-Za-z0-9_-]{43}$/;

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(prefix: string): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `${prefix}${base64url(bytes)}`;
}

export function looksLikeAccessToken(value: string): boolean {
  return TOKEN_RE.test(value);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** PKCE S256: base64url(SHA-256(verifier)) === challenge. */
export async function pkceS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export async function verifyPkce(verifier: string, challenge: string): Promise<boolean> {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return (await pkceS256(verifier)) === challenge;
}

function isLoopback(u: URL): boolean {
  return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
}

/** Адрес возврата при регистрации: https, либо http только на localhost (десктоп и терминал). */
export function isAllowedRedirectUri(value: string): boolean {
  if (typeof value !== "string" || value.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return isLoopback(u);
  // Нативные приложения: собственная схема вида com.example.app:/callback.
  return /^[a-z][a-z0-9+.-]*\.[a-z0-9+.-]+:$/i.test(u.protocol);
}

/** redirect_uri из запроса совпадает с зарегистрированным; для localhost порт может отличаться (RFC 8252). */
export function redirectUriMatches(registered: readonly string[], requested: string): boolean {
  if (registered.includes(requested)) return true;
  let r: URL;
  try {
    r = new URL(requested);
  } catch {
    return false;
  }
  if (r.protocol !== "http:" || !isLoopback(r)) return false;
  return registered.some((reg) => {
    try {
      const g = new URL(reg);
      return g.protocol === "http:" && g.hostname === r.hostname && g.pathname === r.pathname && g.search === r.search;
    } catch {
      return false;
    }
  });
}

/** resource из запроса (RFC 8707): допускаем только наш MCP-сервер. */
export function isOurResource(resource: string | null | undefined): boolean {
  if (!resource) return true;
  const clean = resource.replace(/\/+$/, "");
  return clean === MCP_SERVER_URL || clean === OAUTH_ISSUER;
}

export function protectedResourceMetadata() {
  return {
    resource: MCP_SERVER_URL,
    authorization_servers: [OAUTH_ISSUER],
    bearer_methods_supported: ["header"],
    scopes_supported: [OAUTH_SCOPE],
    resource_name: "xReels",
    resource_documentation: "https://xreels.one/cabinet?section=mcp",
  };
}

export function authorizationServerMetadata() {
  return {
    issuer: OAUTH_ISSUER,
    authorization_endpoint: OAUTH_AUTHORIZE_URL,
    token_endpoint: OAUTH_TOKEN_URL,
    registration_endpoint: OAUTH_REGISTER_URL,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [OAUTH_SCOPE],
    service_documentation: "https://xreels.one/cabinet?section=mcp",
  };
}

/** Заголовок для 401 от MCP: клиент по нему находит метаданные и запускает OAuth. */
export function wwwAuthenticate(error?: "invalid_token"): string {
  const parts = [`Bearer realm="xreels"`, `resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`];
  if (error) parts.push(`error="${error}"`);
  return parts.join(", ");
}

/** Параметры запроса /oauth/authorize (то, что пришло в URL). */
export type AuthorizeParams = {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  state?: string | undefined;
  scope?: string | undefined;
  resource?: string | undefined;
};

export function readAuthorizeParams(search: URLSearchParams | Record<string, unknown>): AuthorizeParams {
  const get = (k: string) => {
    const v = search instanceof URLSearchParams ? search.get(k) : search[k];
    return typeof v === "string" ? v : v == null ? "" : String(v);
  };
  return {
    response_type: get("response_type"),
    client_id: get("client_id"),
    redirect_uri: get("redirect_uri"),
    code_challenge: get("code_challenge"),
    code_challenge_method: get("code_challenge_method") || "S256",
    state: get("state") || undefined,
    scope: get("scope") || undefined,
    resource: get("resource") || undefined,
  };
}

/** Проверка формы запроса без базы; null - всё в порядке, иначе текст ошибки для страницы. */
export function authorizeParamsProblem(p: AuthorizeParams): string | null {
  if (p.response_type !== "code") return "unsupported_response_type";
  if (!p.client_id) return "invalid_client";
  if (!p.redirect_uri) return "invalid_redirect_uri";
  if (!/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge) || p.code_challenge_method !== "S256") return "invalid_pkce";
  if (!isOurResource(p.resource)) return "invalid_target";
  return null;
}

/** Куда вернуть пользователя: redirect_uri + code/error + state. */
export function redirectWith(redirectUri: string, params: Record<string, string | undefined>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
}
