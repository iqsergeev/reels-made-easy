/**
 * Свои ключи модулей HeyGen и ElevenLabs (1.443): чистые правила без сети и базы.
 * Каждый пользователь подключает свой аккаунт сервиса; общего ключа сайта для этих модулей нет.
 * Сам ключ живёт только на сервере (Supabase Vault, миграция 0092), в браузер уходит маска «••••1234».
 */

export const MODULE_KEY_IDS = ["heygen", "elevenlabs"] as const;
export type ModuleKeyId = (typeof MODULE_KEY_IDS)[number];

export function isModuleKeyId(v: unknown): v is ModuleKeyId {
  return typeof v === "string" && (MODULE_KEY_IDS as readonly string[]).includes(v);
}

/** Где взять ключ (страницы самих сервисов). */
export const MODULE_KEYS_URL: Record<ModuleKeyId, string> = {
  heygen: "https://app.heygen.com/settings/api",
  elevenlabs: "https://elevenlabs.io/app/settings/api-keys",
};

/** Убирает пробелы, переносы и кавычки, которые остаются при копировании. */
export function cleanModuleKey(raw: string): string {
  return raw.trim().replace(/^["'\u0060]+|["'\u0060]+$/g, "").trim();
}

/** Ключ похож на ключ: 16-300 символов без пробелов. Точную проверку делает сам сервис. */
export function looksLikeModuleKey(raw: string): boolean {
  return /^[A-Za-z0-9_\-.:=+/]{16,300}$/.test(raw);
}

/** Маска для показа: только последние 4 символа. */
export function maskModuleKey(last4: string | null | undefined): string | null {
  const tail = (last4 ?? "").trim().slice(-4);
  return tail.length === 4 ? "••••" + tail : null;
}

export type ModuleKeyError = "bad_format" | "invalid" | "forbidden" | "unreachable" | "save";

export const MODULE_KEY_ERROR_TEXT: Record<ModuleKeyError, string> = {
  bad_format: "Это не похоже на ключ. Скопируй его целиком, без пробелов.",
  invalid: "Сервис не принял этот ключ. Проверь, что скопировал его целиком, или создай новый.",
  forbidden: "У ключа нет нужных прав. Создай ключ с полным доступом.",
  unreachable: "Не получилось проверить ключ - сервис не ответил. Попробуй ещё раз чуть позже.",
  save: "Не получилось сохранить ключ. Попробуй ещё раз.",
};

export type ModuleKeyStatus = { connected: boolean; mask: string | null };
export type ModuleKeysState = Record<ModuleKeyId, ModuleKeyStatus>;
