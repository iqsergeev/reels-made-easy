/**
 * Куда ведёт «назад» (кнопка «← Модули») со вкладки подключения аккаунтов (?section=zernio).
 *
 * Раньше «назад» всегда открывал блок «Модули» в окне «Мой аккаунт», даже если человек пришёл
 * из нового чата OKI по кнопке «Подключи аккаунт». Теперь запоминаем, откуда пришли:
 * - из раздела кабинета (чат, «Цех», медиаплан...) - возвращаемся в этот раздел;
 * - из блока «Модули» в «Моём аккаунте» - снова открываем «Мой аккаунт» на «Модулях»;
 * - открыли по прямой ссылке или извне - как раньше, «Мой аккаунт» на «Модулях».
 *
 * Как хранится: в записи истории вкладки zernio лежит метка { from, url, settings? }.
 * Если пришли из «Моего аккаунта», перед zernio добавляется служебная запись истории с тем же
 * адресом и меткой { settings: true } - тогда системная кнопка «назад» и свайп возвращают
 * в «Мой аккаунт» так же, как кнопка на странице. Запасная копия метки - в sessionStorage
 * (на случай, если возврат из входа в соцсеть перезапишет состояние истории).
 */

export const ZERNIO_BACK_KEY = "xreelsZernioBack";
const STORE_KEY = "xreels.zernioBack";

export type ZernioBackMark = {
  /** Адрес вкладки zernio, к которой относится метка. */
  url: string;
  /** Адрес, откуда пришли (для проверки, что предыдущая запись истории - именно он). */
  from: string;
  /** Пришли из блока «Модули» в окне «Мой аккаунт». */
  settings?: boolean;
};

type HistoryLike = Pick<History, "state" | "pushState" | "replaceState">;

export function currentUrl(): string {
  return window.location.pathname + window.location.search;
}

function isZernioUrl(url: string): boolean {
  const q = url.indexOf("?");
  if (q < 0) return false;
  const section = new URLSearchParams(url.slice(q + 1)).get("section");
  return section === "zernio" || section === "socials";
}

function readMark(state: unknown): ZernioBackMark | null {
  if (!state || typeof state !== "object") return null;
  const mark = (state as Record<string, unknown>)[ZERNIO_BACK_KEY];
  if (!mark || typeof mark !== "object") return null;
  const m = mark as Partial<ZernioBackMark>;
  if (typeof m.url !== "string" || typeof m.from !== "string") return null;
  return { url: m.url, from: m.from, ...(m.settings ? { settings: true } : {}) };
}

function storeMark(mark: ZernioBackMark | null) {
  try {
    if (mark) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(mark));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch {
    // Без sessionStorage остаётся метка в истории.
  }
}

function storedMark(): ZernioBackMark | null {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    return raw ? readMark({ [ZERNIO_BACK_KEY]: JSON.parse(raw) }) : null;
  } catch {
    return null;
  }
}

function withMark(state: unknown, mark: ZernioBackMark | null): Record<string, unknown> {
  const base = state && typeof state === "object" ? { ...(state as Record<string, unknown>) } : {};
  if (mark) base[ZERNIO_BACK_KEY] = mark;
  else delete base[ZERNIO_BACK_KEY];
  return base;
}

/** Служебная запись истории «Мой аккаунт → Модули» прямо перед вкладкой zernio. */
export function isSettingsReturnEntry(state: unknown = typeof window === "undefined" ? null : window.history.state): boolean {
  if (!state || typeof state !== "object") return false;
  const mark = (state as Record<string, unknown>)[ZERNIO_BACK_KEY];
  return Boolean(mark && typeof mark === "object" && (mark as { settings?: unknown }).settings === true && !("url" in (mark as object)));
}

/**
 * Вызывать прямо перед переходом на вкладку zernio изнутри кабинета.
 * fromSettings - переход из блока «Модули» окна «Мой аккаунт».
 */
export function rememberZernioOrigin(history: HistoryLike = window.history, fromSettings = false) {
  if (typeof window === "undefined") return;
  const from = currentUrl();
  // Уже на вкладке zernio: метку не трогаем.
  if (isZernioUrl(from)) return;
  if (fromSettings) {
    history.pushState(withMark(history.state, null as never), "", from);
    const st = history.state && typeof history.state === "object" ? { ...(history.state as Record<string, unknown>) } : {};
    st[ZERNIO_BACK_KEY] = { settings: true };
    history.replaceState(st, "", from);
  }
  pendingOrigin = { from, settings: fromSettings };
}

let pendingOrigin: { from: string; settings: boolean } | null = null;

/**
 * Вызывать сразу после перехода на вкладку zernio (go/setScreen). Если адрес стал zernio
 * и переход был изнутри кабинета, записывает метку в текущую запись истории.
 */
export function commitZernioOrigin(history: HistoryLike = window.history) {
  if (typeof window === "undefined") return;
  const origin = pendingOrigin;
  pendingOrigin = null;
  if (!origin) return;
  const url = currentUrl();
  if (!isZernioUrl(url)) return;
  const mark: ZernioBackMark = { url, from: origin.from, ...(origin.settings ? { settings: true } : {}) };
  history.replaceState(withMark(history.state, mark), "", window.location.pathname + window.location.search + window.location.hash);
  storeMark(mark);
}

function isReloadOrHistoryNav(): boolean {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === "reload" || nav?.type === "back_forward";
  } catch {
    return false;
  }
}

/** Метка возврата для текущей вкладки zernio, если она есть. */
export function zernioBackMark(): ZernioBackMark | null {
  if (typeof window === "undefined") return null;
  const url = currentUrl();
  if (!isZernioUrl(url)) return null;
  const fromHistory = readMark(window.history.state);
  if (fromHistory && fromHistory.url === url) return fromHistory;
  // Запасная копия - только при перезагрузке или возврате по истории. При обычном переходе
  // по адресу (прямая ссылка) старая копия не считается: «назад» ведёт в «Модули», как раньше.
  const stored = storedMark();
  if (stored && stored.url === url && isReloadOrHistoryNav()) return stored;
  return null;
}

export function clearZernioBackMark() {
  storeMark(null);
}

/**
 * Решение для кнопки «назад»:
 * - "history" - предыдущая запись истории внутри приложения, это место, откуда пришли: history.back();
 * - "settings" - вернуться в «Мой аккаунт» на «Модули» (как раньше).
 */
export function zernioBackAction(mark: ZernioBackMark | null, historyLength: number): "history" | "settings" {
  if (!mark) return "settings";
  if (historyLength <= 1) return "settings";
  // Метку ставим только при переходе изнутри кабинета, значит предыдущая запись - наше приложение.
  return "history";
}
