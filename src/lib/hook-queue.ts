/** Очередь хуков на экране загрузки: хуки пишутся параллельно с загрузкой файлов.
 *
 *  Генерации не нужен сам файл — только ниша, бриф и число подложек.
 *  Поэтому хук можно заказать в тот же момент, когда человек выбрал ролик.
 *  Функции чистые, чтобы их можно было покрыть тестами без UI.
 */
import { normalizeCodeWord, withCodeWord } from "./hook-text";
import type { HookLang } from "./cabinet-content";

/** Сколько хуков просим у сервера за один запрос. Совпадает с прежним лимитом generateHookPreview. */
export const HOOK_GENERATE_CHUNK = 10;

export type HookStatus = "queued" | "loading" | "ready" | "error";

export type HookDraft = {
  id: string;
  hookText: string;
  hookStatus: HookStatus;
};

/** Идентификаторы подложек, для которых ещё не заказали хук. */
export function idsNeedingHooks(files: HookDraft[]): string[] {
  return files.filter((file) => file.hookStatus === "queued").map((file) => file.id);
}

/** Все хуки написаны и не пустые — можно собирать ролики (если загрузка тоже готова). */
export function hooksAreReady(files: HookDraft[]): boolean {
  return (
    files.length > 0 &&
    files.every((file) => file.hookStatus === "ready" && file.hookText.trim().length > 0)
  );
}

export function hooksAreLoading(files: Pick<HookDraft, "hookStatus">[]): boolean {
  return files.some((file) => file.hookStatus === "queued" || file.hookStatus === "loading");
}

/** Кнопка «Собрать ролики»: все файлы на месте, загружены, хуки готовы. */
export function canAssembleBatch(opts: {
  fileCount: number;
  allUploaded: boolean;
  hooksReady: boolean;
  demo: boolean;
  exact: number | null;
}): boolean {
  if (opts.fileCount === 0 || !opts.allUploaded || !opts.hooksReady) return false;
  if (opts.demo && opts.exact !== null && opts.fileCount !== opts.exact) return false;
  return true;
}

/** Раскладывает ответ генерации по id. Уже удаленные файлы пропускаем. Пустой текст — ошибка. */
export function applyGeneratedHooks<T extends HookDraft>(
  files: T[],
  ids: string[],
  hooks: string[],
): T[] {
  const assigned = new Map(ids.map((id, i) => [id, (hooks[i] ?? "").trim()]));
  return files.map((file) => {
    if (!assigned.has(file.id)) return file;
    const hookText = assigned.get(file.id)!;
    return { ...file, hookText, hookStatus: hookText ? "ready" : "error" };
  });
}

export function markHooksLoading<T extends HookDraft>(
  files: T[],
  ids: ReadonlySet<string> | string[],
): T[] {
  const set = ids instanceof Set ? ids : new Set(ids);
  return files.map((file) => (set.has(file.id) ? { ...file, hookStatus: "loading" } : file));
}

export function markHooksError<T extends HookDraft>(
  files: T[],
  ids: ReadonlySet<string> | string[],
): T[] {
  const set = ids instanceof Set ? ids : new Set(ids);
  return files.map((file) =>
    set.has(file.id) && file.hookStatus === "loading" ? { ...file, hookStatus: "error" } : file,
  );
}

export function queueHooksForRetry<T extends HookDraft>(
  files: T[],
  ids: ReadonlySet<string> | readonly string[] | "all",
): T[] {
  const all = ids === "all";
  const set = all ? null : ids instanceof Set ? ids : new Set(ids);
  return files.map((file) => {
    if (!all && set && !set.has(file.id)) return file;
    return { ...file, hookText: all ? "" : file.hookText, hookStatus: "queued" };
  });
}

/** Разбивает запрос на пачки, чтобы не просить у модели сразу сотню хуков. */
export function hookGenerateChunks(count: number, size = HOOK_GENERATE_CHUNK): number[] {
  if (count <= 0) return [];
  const chunks: number[] = [];
  let left = count;
  while (left > 0) {
    const n = Math.min(size, left);
    chunks.push(n);
    left -= n;
  }
  return chunks;
}

export type HookGenerateResult = { hooks: string[]; source: "ai" | "templates" };

/** Собирает хуки пачками, сохраняя порядок. Параллельность — как у загрузки файлов, по две пачки. */
export async function collectHookChunks(
  counts: number[],
  generate: (count: number) => Promise<HookGenerateResult>,
  concurrency = 2,
): Promise<HookGenerateResult> {
  if (counts.length === 0) return { hooks: [], source: "ai" };
  const results: HookGenerateResult[] = new Array(counts.length);
  let next = 0;
  const worker = async () => {
    while (next < counts.length) {
      const i = next;
      next += 1;
      results[i] = await generate(counts[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, counts.length) }, () => worker()));
  return {
    hooks: results.flatMap((result) => result.hooks),
    source: results.some((result) => result.source === "templates") ? "templates" : "ai",
  };
}

/** Подставляет новое кодовое слово в уже готовые хуки, не дожидаясь перегенерации. */
export function rewriteHooksCodeWord<T extends HookDraft>(
  files: T[],
  previous: string,
  next: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): T[] {
  const from = normalizeCodeWord(previous);
  const to = normalizeCodeWord(next);
  return files.map((file) => {
    if (!file.hookText) return file;
    const hookText = withCodeWord(file.hookText.split(from).join(to), to, lang, tone);
    return { ...file, hookText };
  });
}
