/**
 * Свой ключ Zernio у пользователя: чистые правила без сети и базы.
 * Каждый пользователь, включая админов, работает только через свой ключ,
 * который он вставляет в модуле Zernio. Общий ключ сайта не используется ни для кого. Сам ключ живёт только на сервере (Supabase Vault), в браузер уходит маска.
 */

/** Где пользователь берёт ключ. */
export const ZERNIO_KEYS_URL = "https://zernio.com/dashboard/api-keys";

/** Откуда взят ключ: user - свой ключ пользователя, none - ключа нет. */
export type ZernioKeySource = "user" | "none";

/** Ключ Zernio: «sk_» и длинная строка (в доках 64 hex-символа), без пробелов. */
export function looksLikeZernioKey(raw: string): boolean {
  return /^sk_[A-Za-z0-9_-]{16,200}$/.test(raw);
}

/** Убирает пробелы, переносы и кавычки, которые остаются при копировании. */
export function cleanZernioKey(raw: string): string {
  return raw.trim().replace(/^["'`]+|["'`]+$/g, "").trim();
}

/** Маска для показа: только последние 4 символа. Пустое - null. */
export function maskZernioKey(last4: string | null | undefined): string | null {
  const tail = (last4 ?? "").trim().slice(-4);
  return tail.length === 4 ? `sk_••••${tail}` : null;
}

/**
 * Какой ключ брать: только свой ключ пользователя (у админов тоже). Нет ключа - source "none", key null.
 */
export function pickZernioKey(p: {
  userKey: string | null | undefined;
}): { key: string | null; source: ZernioKeySource } {
  return p.userKey ? { key: p.userKey, source: "user" } : { key: null, source: "none" };
}

/** Источник ключа для batch-задач: один ключ (как раньше) или функция «ключ пользователя». */
export type ZernioKeySourceFn = (userId: string) => Promise<string | undefined>;

export async function resolveZernioKey(
  src: string | undefined | ZernioKeySourceFn,
  userId: string,
): Promise<string | undefined> {
  if (typeof src === "function") return src(userId);
  return src || undefined;
}

export type ZernioKeyError = "bad_format" | "invalid" | "unreachable" | "forbidden";

export const ZERNIO_KEY_ERROR_TEXT: Record<ZernioKeyError, string> = {
  bad_format: "Это не похоже на ключ автопостинга. Он начинается с sk_ и копируется целиком.",
  invalid: "Сервис автопостинга не принял этот ключ. Проверь, что скопировал его целиком, или создай новый.",
  unreachable: "Не получилось проверить ключ - сервис автопостинга не ответил. Попробуй ещё раз чуть позже.",
  forbidden: "Этот ключ не может управлять аккаунтами. Создай ключ с полным доступом.",
};
