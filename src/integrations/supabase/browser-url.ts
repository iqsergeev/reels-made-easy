/** Хосты, где бэкенд проксируется на тот же домен (без отдельного API-домена). */
export const SAME_ORIGIN_HOSTS = ["xreels.one", "www.xreels.one"];

/** В браузере на основном домене ходим в бэкенд через тот же origin - отдельный API-домен режут некоторые сети и VPN. */
export function resolveBrowserSupabaseUrl(publicUrl: string, location?: { hostname: string; origin: string }): string {
  const loc = location ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc || !SAME_ORIGIN_HOSTS.includes(loc.hostname)) return publicUrl;
  return loc.origin.replace(/\/+$/, "");
}

/** Ключ сессии как у публичного URL, чтобы смена адреса не разлогинила пользователей. */
export function sessionStorageKey(publicUrl: string): string {
  return `sb-${new URL(publicUrl).hostname.split(".")[0]}-auth-token`;
}
