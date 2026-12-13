/**
 * API-ключи xReels для MCP (обратная модель: наш сервер подключается в ИИ-ассистента пользователя).
 * Ключ показываем один раз при создании; в базе только SHA-256 и короткий префикс для списка.
 * Чистые функции: работают и в браузере, и в воркере (Web Crypto).
 */

/**
 * Рабочий домен MCP-коннектора: из него выводятся адрес сервера, OAuth (issuer, эндпоинты, resource)
 * и ссылки в подсказках. Прежний xreels.one для коннектора не используем (домен не отвечает).
 */
export const MCP_ORIGIN = "https://xreels.fun";
/** Адрес MCP-сервера (Streamable HTTP). Поддомен не используем: путь на основном домене. */
export const MCP_SERVER_URL = `${MCP_ORIGIN}/mcp`;
/** Страница тарифа: блок оплаты в «Социальных сетях». */
export const PLANS_URL = `${MCP_ORIGIN}/cabinet?section=socials#subscription-plan`;
export const UNPACK_URL = `${MCP_ORIGIN}/cabinet?section=unpack`;
export const MCP_SECTION_URL = `${MCP_ORIGIN}/cabinet?section=mcp`;

export const API_KEY_PREFIX = "xr_";
/** Сколько символов ключа показываем в списке (вместе с xr_). */
export const API_KEY_VISIBLE = 10;
export const API_KEY_NAME_MAX = 60;
/** Активных ключей на человека. */
export const API_KEYS_MAX = 10;
/** Лимит запросов на ключ: столько вызовов за окно. */
export const MCP_RATE_LIMIT = 60;
export const MCP_RATE_WINDOW_SECONDS = 60;

const KEY_RE = /^xr_[A-Za-z0-9_-]{43}$/;

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Новый ключ: xr_ и 32 случайных байта (base64url, 43 символа). */
export function generateApiKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `${API_KEY_PREFIX}${base64url(bytes)}`;
}

export function looksLikeApiKey(value: string): boolean {
  return KEY_RE.test(value);
}

/** Видимая часть ключа для списка: xr_AbCdEfG. */
export function apiKeyPrefix(key: string): string {
  return key.slice(0, API_KEY_VISIBLE);
}

/** SHA-256 ключа в hex: в базе храним только его. */
export async function hashApiKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ключ из заголовка Authorization: Bearer xr_...; иначе null. */
export function bearerApiKey(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  if (!m) return null;
  return looksLikeApiKey(m[1]!) ? m[1]! : null;
}

/** OAuth-токен доступа из заголовка Authorization: Bearer xro_...; иначе null. */
export function bearerAccessToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(xro_[A-Za-z0-9_-]{43})\s*$/i.exec(header ?? "");
  return m ? m[1]! : null;
}

export function cleanKeyName(name: string | null | undefined): string {
  return (name ?? "").replace(/\s+/g, " ").trim().slice(0, API_KEY_NAME_MAX);
}

export type ApiKeyItem = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Права по разделам (mcp-scopes.ts); у ключей до 0079 - полный доступ. */
  scopes: import("./mcp-scopes").McpScopes;
  /** Срок действия; null - без срока. */
  expiresAt: string | null;
  /** Переключатель «Действия» (0081): разрешает сборку, хуки, генерацию и запись. */
  actionsEnabled: boolean;
};
