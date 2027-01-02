/**
 * Раздел «Охватные ролики» в «Студии»: чистые правила без базы и сети.
 *
 * Охватный ролик собирается из готового шаблона (reach_templates, статус ready):
 * подложка клиента встаёт в начало или в середину трендового ролика, текст хука
 * перерисовывается, хвост и музыка остаются. Одна партия kind=reach = один шаблон
 * и одна подложка = один ролик. Поэтому несколько шаблонов — несколько партий.
 *
 * Охватные ролики - только в подписке: без неё база шаблонов видна (превью и видео),
 * но выбрать и собрать нельзя - ни в интерфейсе, ни в createReachBatches. С подпиской -
 * до REACH_MAX_PER_REQUEST за раз. Демо (три подложки) остаётся у «Роликов из галереи».
 */
import { HOOK_TEXT_MAX, sanitizeDashes } from "./hook-text";

/** Сколько охватных роликов можно заказать за одно нажатие с подпиской. */
export const REACH_MAX_PER_REQUEST = 10;
/** «Подобрать автоматически»: столько шаблонов берём, если человек не выбрал сам. */
export const REACH_AUTO_COUNT = 3;
/** Бакет исходников клиента (тот же, что у «Роликов из галереи»). */
export const REACH_SOURCE_BUCKET = "reel-source-videos";
/** Приватный бакет шаблонов (0016). */
export const REACH_TEMPLATE_BUCKET = "reach-templates";
/** Свой трендовый ролик клиента — до 200 МБ, только видео. */
export const REACH_TEMPLATE_MAX_BYTES = 200 * 1024 * 1024;
/** Сколько своих шаблонов клиент может держать в разборе одновременно. */
export const REACH_PENDING_UPLOADS_MAX = 3;
/** Сколько сохранённых подложек («Ваши подложки») показываем на выбор. */
export const REACH_BACKINGS_MAX = 24;

export type ReachLayerLike = {
  content: string;
  region?: string | null;
  z_index?: number | null;
  start_sec?: number | string | null;
};

/** Текст хука шаблона: слои hook по порядку, тире короткие, пробелы схлопнуты. */
export function templateHookText(layers: readonly ReachLayerLike[] | null | undefined): string {
  const hook = [...(layers ?? [])]
    .filter((l) => (l.region ?? "hook") === "hook" && typeof l.content === "string" && l.content.trim())
    .sort((a, b) => Number(a.start_sec ?? 0) - Number(b.start_sec ?? 0) || Number(a.z_index ?? 0) - Number(b.z_index ?? 0));
  const text = hook.map((l) => l.content.replace(/\s+/g, " ").trim()).join(" ");
  return sanitizeDashes(text).trim().slice(0, HOOK_TEXT_MAX);
}

export type ReachTemplateCard = {
  id: string;
  hook: string;
  hookType: "person" | "other" | "unknown";
  /** Где встанет подложка: начало или середина. */
  insertPosition: "start" | "middle";
  durationSec: number | null;
  /** Подписанная ссылка на кадр-превью (1 час) или пустая строка. */
  previewUrl: string;
  /** Свой загруженный шаблон клиента (его ответственность), а не библиотека. */
  own: boolean;
  /** Сколько раз клиент уже собирал ролик на этом шаблоне. */
  used: number;
  createdAt: string;
};

/**
 * Автоподбор: сначала шаблоны, на которых клиент ещё не собирал, потом реже
 * использованные; среди равных — свежие. Возвращает id в порядке выбора.
 */
export function pickAutoTemplates(
  templates: readonly Pick<ReachTemplateCard, "id" | "used" | "createdAt">[],
  count: number,
): string[] {
  const n = Math.max(0, Math.floor(count));
  return [...templates]
    .sort((a, b) => a.used - b.used || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    .slice(0, n)
    .map((t) => t.id);
}

/** Сколько охватных роликов можно заказать сейчас: без подписки - ноль. */
export function reachAllowance({ active }: { active: boolean; usedVideos?: number }): number {
  // Охватные ролики - только в подписке: без неё база видна, но собрать нельзя (и в демо тоже).
  return active ? REACH_MAX_PER_REQUEST : 0;
}

/** Сколько роликов уйдёт в работу при автоподборе. */
export function autoPickCount(allowance: number, available: number): number {
  return Math.max(0, Math.min(REACH_AUTO_COUNT, allowance, available));
}

/** Переносит хук на строки для drawtext (воркер сам строки охватного слоя не переносит). */
export function wrapHookLines(text: string, maxChars = 20): string {
  const words = sanitizeDashes(text).replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (!line) line = word;
    else if (`${line} ${word}`.length <= maxChars) line = `${line} ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

/**
 * Ручной слой хука для шаблона без vision-ключа: воркер по нему перерисует текст
 * на подложке (reach-vision.mjs → manual). Позиция — верх кадра, по центру.
 */
export function manualHookLayers(hookText: string) {
  const content = wrapHookLines(hookText.slice(0, HOOK_TEXT_MAX));
  if (!content) return [];
  return [
    {
      content,
      x: 0.5,
      y: 250 / 1920,
      align: "center" as const,
      font_size: 64,
      font_weight: "bold" as const,
      font_color: "white",
      stroke_color: "black",
      stroke_width: 4,
      start_sec: 0,
      region: "hook" as const,
    },
  ];
}

/** Безопасное имя файла в бакете: латиница, цифры, точка, дефис. */
export function safeFileName(name: string, fallback = "video.mp4"): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(-80);
  return cleaned || fallback;
}

/**
 * Копия подложки для очередной охватной партии: object_path в reel_batch_assets
 * уникален, поэтому одна и та же подложка в нескольких партиях — это копии.
 */
export function reachBackingCopyPath(userId: string, key: string, fileName: string): string {
  return `${userId}/reach/${key}-${safeFileName(fileName)}`;
}

export type BackingRow = {
  object_path: string;
  file_name: string;
  file_size: number | null;
  content_type: string | null;
  created_at: string;
};

/**
 * Прошлые подложки клиента для выбора: только видео, без копий для охватных
 * (папка reach/), одна запись на файл, свежие первыми.
 */
export function reusableBackings(rows: readonly BackingRow[], userId: string, max = REACH_BACKINGS_MAX): BackingRow[] {
  const seen = new Set<string>();
  const out: BackingRow[] = [];
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const row of sorted) {
    if (!row.content_type?.startsWith("video/")) continue;
    if (!row.object_path.startsWith(`${userId}/`)) continue;
    if (row.object_path.startsWith(`${userId}/reach/`)) continue;
    const key = `${row.file_name}:${row.file_size ?? 0}`;
    if (seen.has(key) || seen.has(row.object_path)) continue;
    seen.add(key);
    seen.add(row.object_path);
    out.push(row);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Путь подложки, который можно сохранить в «Ваши подложки» (user_backings, 0021):
 * своя папка в reel-source-videos, без «..» и не служебная копия из reach/.
 */
export function isOwnBackingPath(userId: string, path: string): boolean {
  return (
    !!userId &&
    path.length > userId.length + 1 &&
    path.length <= 700 &&
    path.startsWith(`${userId}/`) &&
    !path.includes("..") &&
    !path.startsWith(`${userId}/reach/`)
  );
}

export type SavedBackingRow = BackingRow & { last_used_at: string | null; poster_path?: string | null };

/**
 * «Ваши подложки» по порядку: сначала последняя использованная в охватном ролике,
 * потом остальные использованные, потом никогда не использованные; среди равных - свежие.
 * Первая в списке выбрана по умолчанию.
 */
export function sortSavedBackings<T extends SavedBackingRow>(rows: readonly T[], userId: string, max = REACH_BACKINGS_MAX): T[] {
  return rows
    .filter((r) => isOwnBackingPath(userId, r.object_path) && (r.content_type ?? "").startsWith("video/"))
    .sort(
      (a, b) =>
        (b.last_used_at ?? "").localeCompare(a.last_used_at ?? "") ||
        b.created_at.localeCompare(a.created_at) ||
        a.object_path.localeCompare(b.object_path),
    )
    .slice(0, max);
}

/** Таблицы ещё нет (миграция не применена): PostgREST PGRST205 или Postgres 42P01. */
export function isMissingRelation(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "PGRST205" || error.code === "42P01") return true;
  return /relation .* does not exist|could not find the table/i.test(error.message ?? "");
}

/** Путь своего шаблона клиента в бакете reach-templates (совпадает с reachObjectPaths воркера). */
export function ownTemplateSourcePath(ownerId: string | null, templateId: string, fileName: string): string {
  const folder = ownerId ? `${ownerId}/${templateId}` : `library/${templateId}`;
  const ext = /\.mov$/i.test(fileName) ? "mov" : "mp4";
  return `${folder}/source.${ext}`;
}

/** Что показать по «Смотреть» в базе шаблонов: исходник, а если его уже нет - tail.mp4. Только из папки шаблона. */
export function templateWatchPath(folder: string, sourcePath?: string | null, tailPath?: string | null): string | null {
  for (const p of [sourcePath, tailPath]) {
    if (p && p.startsWith(folder) && !p.includes("..")) return p;
  }
  return null;
}
