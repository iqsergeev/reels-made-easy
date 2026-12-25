/**
 * Права API-ключа MCP по разделам xReels (как в Virale: чтение и запись отдельно по каждому разделу).
 * Хранятся в public.api_keys.scopes (jsonb, миграция 0079): { profile: { read: true, write: false }, ... }.
 * Ключи до 0079 (scopes = null) работают как раньше: все разделы, чтение и запись.
 * Запись (сборка, генерация, публикации) дополнительно закрыта флагом сервера MCP_WRITE_TOOLS_ENABLED.
 */
export const MCP_AREAS = [
  "profile",
  "niche",
  "workshop",
  "content",
  "plan",
  "stats",
  "chat",
] as const;
export type McpArea = (typeof MCP_AREAS)[number];
export type McpAccess = { read: boolean; write: boolean };
export type McpScopes = Record<McpArea, McpAccess>;

export const MCP_AREA_LABEL: Record<McpArea, { ru: string; en: string }> = {
  profile: { ru: "Профиль и база знаний о тебе", en: "Profile and knowledge base about you" },
  niche: { ru: "Ниша", en: "Niche" },
  workshop: { ru: "Производство и сценарии", en: "Workshop and scripts" },
  content: { ru: "Мой контент", en: "My content" },
  plan: { ru: "Медиаплан и публикации", en: "Media plan and posts" },
  stats: { ru: "Статистика", en: "Stats" },
  chat: { ru: "Чат OKI", en: "OKI chat" },
};

/** По умолчанию в окне создания: чтение везде, запись выключена. */
export function defaultScopes(): McpScopes {
  return Object.fromEntries(MCP_AREAS.map((a) => [a, { read: true, write: false }])) as McpScopes;
}

/**
 * Ключ, созданный при входе через OAuth (Claude, ChatGPT, Grok): чтение везде и запись в «Цех и сценарии»,
 * «Мой контент» и «Медиаплан», чтобы новый человек сразу собирал ролики, хуки, генерировал картинки и видео
 * и ставил готовые карусели в медиаплан.
 */
export function oauthScopes(): McpScopes {
  return {
    ...defaultScopes(),
    workshop: { read: true, write: true },
    content: { read: true, write: true },
    plan: { read: true, write: true },
  };
}

export function fullScopes(): McpScopes {
  return Object.fromEntries(MCP_AREAS.map((a) => [a, { read: true, write: true }])) as McpScopes;
}

/** Из базы или запроса в строгий вид: неизвестные разделы отбрасываем, запись включает чтение. null - старый ключ, полный доступ. */
export function normalizeScopes(raw: unknown): McpScopes {
  if (raw === null || raw === undefined) return fullScopes();
  const src = (typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const out = {} as McpScopes;
  for (const a of MCP_AREAS) {
    const v = (src[a] && typeof src[a] === "object" ? src[a] : {}) as Record<string, unknown>;
    const write = v["write"] === true;
    out[a] = { read: v["read"] === true || write, write };
  }
  return out;
}

export function hasAnyScope(s: McpScopes): boolean {
  return MCP_AREAS.some((a) => s[a].read || s[a].write);
}

export function canUse(s: McpScopes, area: McpArea, need: "read" | "write"): boolean {
  return need === "write" ? s[area].write : s[area].read;
}

/** Короткая подпись прав для списка ключей: «Профиль и распаковка: чтение, Ниша: чтение и запись». */
export function scopesSummary(s: McpScopes, lang: "ru" | "en"): string {
  const parts = MCP_AREAS.filter((a) => s[a].read || s[a].write).map((a) => {
    const what = s[a].write
      ? lang === "en"
        ? "read and write"
        : "чтение и запись"
      : lang === "en"
        ? "read"
        : "чтение";
    return `${MCP_AREA_LABEL[a][lang]}: ${what}`;
  });
  return parts.length ? parts.join(", ") : lang === "en" ? "no access" : "без доступа";
}

/** Сроки действия ключа в окне создания (дни; null - без срока). */
export const KEY_EXPIRY_OPTIONS = [null, 7, 30, 90, 365] as const;
export type KeyExpiryDays = (typeof KEY_EXPIRY_OPTIONS)[number];

export function expiryIso(days: number | null, now = Date.now()): string | null {
  return days ? new Date(now + days * 86_400_000).toISOString() : null;
}

export function isExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  return Boolean(expiresAt) && new Date(expiresAt!).getTime() <= now;
}
