/**
 * 1.486: после выкатки старые чанки JS удаляются, и вкладка, открытая до выкатки, при переходе в раздел
 * получает 404 (HTML вместо JS) - падала на «Страница не загрузилась». Такую ошибку чиним одной перезагрузкой:
 * свежая страница берёт новые чанки. Защита от цикла: метка в sessionStorage, второй раз за минуту не перезагружаем.
 */
export const CHUNK_RELOAD_KEY = "xr-chunk-reload-at";
export const CHUNK_RELOAD_WINDOW_MS = 60_000;

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading (CSS )?chunk [\w-]+ failed|is not a valid JavaScript MIME type|Expected a JavaScript(-or-Wasm)? module script/i;

/** Ошибка загрузки чанка (динамический import или CSS), а не ошибка в коде раздела. */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const e = error as { message?: unknown; name?: unknown };
  const text = typeof error === "string" ? error : typeof e.message === "string" ? e.message : String(error);
  return CHUNK_ERROR_RE.test(text) || e.name === "ChunkLoadError";
}

type ReloadEnv = { storage: Pick<Storage, "getItem" | "setItem"> | null; now: number; reload: () => void };

function realEnv(): ReloadEnv | null {
  if (typeof window === "undefined") return null;
  let storage: ReloadEnv["storage"] = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return { storage, now: Date.now(), reload: () => window.location.reload() };
}

/**
 * Перезагрузить страницу один раз, если это ошибка загрузки чанка. true - перезагрузка запущена.
 * Без sessionStorage не перезагружаем: иначе нечем защититься от цикла.
 */
export function reloadOnceOnChunkError(error: unknown, env: ReloadEnv | null = realEnv()): boolean {
  if (!env || !env.storage || !isChunkLoadError(error)) return false;
  try {
    const last = Number(env.storage.getItem(CHUNK_RELOAD_KEY) ?? 0);
    if (last && env.now - last < CHUNK_RELOAD_WINDOW_MS) return false;
    env.storage.setItem(CHUNK_RELOAD_KEY, String(env.now));
  } catch {
    return false;
  }
  env.reload();
  return true;
}

let installed = false;
/** Ловит ошибки предзагрузки чанков Vite и необработанные отказы динамического import. */
export function installChunkReload(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("vite:preloadError", (ev) => {
    const err = (ev as Event & { payload?: unknown }).payload;
    if (reloadOnceOnChunkError(err ?? new Error("Unable to preload CSS"))) ev.preventDefault();
  });
  window.addEventListener("unhandledrejection", (ev) => {
    if (reloadOnceOnChunkError(ev.reason)) ev.preventDefault();
  });
}
