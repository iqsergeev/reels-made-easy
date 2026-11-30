/**
 * Журнал загрузок подложек в localStorage: переживает перезагрузку страницы.
 *
 * - «uploading» - файл ещё грузится в хранилище. После перезагрузки такая загрузка уже оборвана
 *   (файл из памяти браузера не вернуть): показываем «Загрузка прервалась - загрузи ещё раз».
 * - «saving» - файл уже в хранилище, но запись в «Твои подложки» ещё не подтверждена.
 *   После перезагрузки дописываем её сами (сервер проверит, что файл лежит в своей папке).
 */
export type JournalItem = { path: string; name: string; size: number; contentType: string };
export type JournalEntry = JournalItem & { state: "uploading" | "saving"; at: number };

/** Старше суток - не трогаем и выбрасываем. */
export const JOURNAL_TTL_MS = 24 * 60 * 60 * 1000;

const key = (userId: string) => `reels-backing-uploads:${userId}`;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function parseJournal(raw: string | null, now = Date.now()): JournalEntry[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (e): e is JournalEntry =>
        Boolean(e) &&
        typeof e.path === "string" &&
        typeof e.name === "string" &&
        typeof e.size === "number" &&
        typeof e.contentType === "string" &&
        (e.state === "uploading" || e.state === "saving") &&
        typeof e.at === "number" &&
        now - e.at < JOURNAL_TTL_MS,
    );
  } catch {
    return [];
  }
}

export function readJournal(userId: string): JournalEntry[] {
  return parseJournal(storage()?.getItem(key(userId)) ?? null);
}

function writeJournal(userId: string, list: JournalEntry[]) {
  const s = storage();
  if (!s) return;
  try {
    if (list.length) s.setItem(key(userId), JSON.stringify(list));
    else s.removeItem(key(userId));
  } catch {
    // Хранилище переполнено или закрыто - журнал не обязателен.
  }
}

export function journalSet(userId: string, item: JournalItem, state: JournalEntry["state"]) {
  const rest = readJournal(userId).filter((e) => e.path !== item.path);
  writeJournal(userId, [...rest, { ...item, state, at: Date.now() }]);
}

export function journalDrop(userId: string, paths: readonly string[]) {
  const drop = new Set(paths);
  writeJournal(
    userId,
    readJournal(userId).filter((e) => !drop.has(e.path)),
  );
}

/**
 * Что делать с журналом при открытии страницы: «saving» - дописать в базу (кроме тех, что уже
 * пришли с сервера), «uploading» - оборванные загрузки, о них сказать человеку.
 */
export function splitJournal(entries: readonly JournalEntry[], known: ReadonlySet<string>) {
  const resave = entries.filter((e) => e.state === "saving" && !known.has(e.path));
  const interrupted = entries.filter((e) => e.state === "uploading" && !known.has(e.path));
  return { resave, interrupted };
}
