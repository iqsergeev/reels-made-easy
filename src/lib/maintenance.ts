/**
 * Режим обслуживания и офлайн-заглушка (1.327).
 * Флаг лежит в public.app_settings.key = 'maintenance' (миграция 0074), читается через
 * get_maintenance_status(). Страница-заглушка - public/offline.html, service worker - public/sw.js.
 */

export type MaintenanceStatus = {
  enabled: boolean;
  /** Свой текст под заголовком. null - стандартный. */
  message: string | null;
};

export const MAINTENANCE_OFF: MaintenanceStatus = { enabled: false, message: null };

export const MAINTENANCE_TITLE = "Сайт временно недоступен, скоро вернёмся";
export const MAINTENANCE_TEXT = "Мы уже разбираемся. Попробуй обновить страницу через пару минут.";
export const OFFLINE_BANNER_TEXT = "Нет соединения";

/** Как часто браузер перепроверяет флаг. */
export const MAINTENANCE_POLL_MS = 60_000;
/** Сколько сервер держит ответ в памяти, чтобы не ходить в базу на каждый запрос. */
export const MAINTENANCE_SERVER_CACHE_MS = 20_000;

const MESSAGE_MAX = 280;

export function parseMaintenanceStatus(value: unknown): MaintenanceStatus {
  if (!value || typeof value !== "object") return MAINTENANCE_OFF;
  const v = value as Record<string, unknown>;
  const enabled = v["enabled"] === true || v["enabled"] === "true";
  const raw = v["message"];
  const message = typeof raw === "string" && raw.trim() ? raw.trim().slice(0, MESSAGE_MAX) : null;
  return { enabled, message };
}

/**
 * Страницы, которые открываются и при включённом режиме: вход и восстановление пароля
 * (чтобы админ мог войти) и админ-панель (переключатель там).
 */
const EXEMPT_PREFIXES = ["/login", "/forgot-password", "/reset-password", "/admin"];

export function isMaintenanceExemptPath(pathname: string): boolean {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  return EXEMPT_PREFIXES.some((p) => path === p || path.startsWith(p + "/"));
}

/** Показывать ли экран обслуживания: включён, посетитель точно не админ, страница не исключение. */
export function shouldShowMaintenance(opts: {
  enabled: boolean;
  isAdmin: boolean;
  pathname: string;
}): boolean {
  return opts.enabled && !opts.isAdmin && !isMaintenanceExemptPath(opts.pathname);
}

/** Service worker регистрируем только на боевом домене: не в dev и не в превью редактора. */
export const SW_HOSTS = ["xreels.one", "www.xreels.one", "xreels.fun", "www.xreels.fun", "app.xreels.fun"] as const;
// ?v= меняется при правке sw.js: CDN кэширует /sw.js до 4 часов, новый адрес сразу отдаёт свежий service worker.
export const SW_URL = "/sw.js?v=1650";

export function shouldRegisterServiceWorker(opts: { prod: boolean; hostname: string }): boolean {
  return opts.prod && (SW_HOSTS as readonly string[]).includes(opts.hostname);
}
