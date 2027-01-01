/** Хосты, где бэкенд проксируется на тот же домен (без отдельного API-домена). */
export const SAME_ORIGIN_HOSTS = ["xreels.one", "www.xreels.one"];

const SIGNED_VIDEO_PATH_RE = /^\/storage\/v1\/object\/sign\/(.+\.(?:mp4|mov|webm|m4v))$/i;

/** В браузере на основном домене ходим в бэкенд через тот же origin - отдельный API-домен режут некоторые сети и VPN. */
export function resolveBrowserSupabaseUrl(publicUrl: string, location?: { hostname: string; origin: string }): string {
  const loc = location ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc || !SAME_ORIGIN_HOSTS.includes(loc.hostname)) return publicUrl;
  return loc.origin.replace(/\/+$/, "");
}

/**
 * В браузере на основном домене переводит подписанные ссылки хранилища (/storage/v1/...)
 * на тот же origin, чтобы превью, ролики и скачивание работали даже при блокировке отдельного API-домена.
 * На других хостах, в SSR и для ссылок вне /storage/v1/ возвращает адрес без изменений.
 */
export function resolveBrowserStorageUrl(
  rawUrl: string | undefined,
  location?: { hostname: string; origin: string },
): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("/") || rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) return rawUrl;
  const loc = location ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc || !SAME_ORIGIN_HOSTS.includes(loc.hostname)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.pathname.startsWith("/storage/v1/")) return rawUrl;
    const base = loc.origin.replace(/\/+$/, "");
    if (parsed.origin === base) return rawUrl;
    return `${base}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return rawUrl;
  }
}

/**
 * Для тегов <video> на xreels.one переводит подписанные видео-ссылки (/storage/v1/object/sign/...mp4)
 * на /media-stream/.../stream: без расширения .mp4 в конце пути прокси-CDN не пытается кешировать
 * новый подписанный URL целиком и не вырезает заголовок Range (Safari сразу получает 206 Partial Content).
 */
export function resolveBrowserVideoUrl(
  rawUrl: string | undefined,
  location?: { hostname: string; origin: string },
): string {
  const sameOrigin = resolveBrowserStorageUrl(rawUrl, location);
  if (!sameOrigin || sameOrigin.startsWith("data:") || sameOrigin.startsWith("blob:")) return sameOrigin;
  const loc = location ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc || !SAME_ORIGIN_HOSTS.includes(loc.hostname)) return sameOrigin;
  try {
    const parsed = sameOrigin.startsWith("/")
      ? new URL(sameOrigin, loc.origin)
      : new URL(sameOrigin);
    if (parsed.searchParams.has("download")) return sameOrigin;
    const match = SIGNED_VIDEO_PATH_RE.exec(parsed.pathname);
    if (!match) return sameOrigin;
    const base = loc.origin.replace(/\/+$/, "");
    return `${base}/media-stream/${match[1]}/stream${parsed.search}${parsed.hash}`;
  } catch {
    return sameOrigin;
  }
}

/** Ключ сессии как у публичного URL, чтобы смена адреса не разлогинила пользователей. */
export function sessionStorageKey(publicUrl: string): string {
  const host = new URL(publicUrl).hostname.toLowerCase();
  // Публичный адрес бэкенда переехал с api.trygrowig.com на xreels.one: ключ оставляем прежним,
  // иначе все вошедшие пользователи оказались бы разлогинены.
  if (host === "xreels.one" || host === "www.xreels.one") return "sb-api-auth-token";
  return `sb-${host.split(".")[0]}-auth-token`;
}
