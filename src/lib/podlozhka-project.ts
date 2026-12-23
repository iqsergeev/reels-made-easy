import { scenarioScreenParagraphs } from "./scenario-samples";
/**
 * «Подложка» (этап 1): один проект на два входа - раздел «Цех» и чат с OKI.
 * Проект = заготовка workshop_drafts (0054): подложка + тип хука (reel_style simple/scenario)
 * + текст на видео + описание + статус. Чат не хранит копию: карточка в чате всегда читает
 * текущую заготовку, поэтому проект из чата виден в «Цехе», а правка в «Цехе» - в чате.
 * Здесь только чистые правила, без сети.
 */
import type { WorkshopDraft, WorkshopDraftStyle } from "./workshop-drafts";
import { adaptLibraryHooksFallback, extractOverlayTopic } from "./oki-overlay-hooks";

/** Тип хука в переключателе: «Простой» или «Сценарный». По умолчанию - простой. */
export type HookMode = WorkshopDraftStyle;
/** Private navigation state only: never goes in a URL, local storage or another account's chat. */
export type WorkshopDraftFocus = {
  id: string;
  accountId: string | null;
  topic: string;
  previewUrl?: string | null;
};

export const DEFAULT_HOOK_MODE: HookMode = "simple";

/** Подложки из чата лежат в своей папке: по пути отличаем проекты, начатые в чате. */
export const CHAT_BACKING_DIR = "oki-chat";

export function chatBackingPath(userId: string, fileName: string, nowMs: number, rand: string): string {
  const safe = fileName
    .replaceAll(/[\\/]/g, "_")
    .normalize("NFKD")
    // Ключи Storage принимают только ASCII: кириллица в имени подложки роняла загрузку к сборке.
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-80);
  return `${userId}/${CHAT_BACKING_DIR}/${nowMs.toString(36)}-${rand}-${safe || "video.mp4"}`;
}

export function isChatProject(draft: Pick<WorkshopDraft, "path">): boolean {
  return draft.path.split("/")[1] === CHAT_BACKING_DIR;
}

/** Переключатель одной кнопкой: следующий режим. */
export function toggleHookMode(mode: HookMode): HookMode {
  return mode === "simple" ? "scenario" : "simple";
}

/** Сценарный доступен после «Распаковки» или с пометкой «без привязки к нише». */
export function resolveHookMode(wanted: HookMode, scenarioAvailable: boolean): HookMode {
  return wanted === "scenario" && !scenarioAvailable ? "simple" : wanted;
}

/** OKI не спрашивает тип: «история» или «сценарный» в просьбе - сценарный, иначе простой. */
export function detectHookMode(text: string): HookMode {
  return /сценарн|сценари[йия]|истори|scenario|story/i.test(text) ? "scenario" : "simple";
}

/** Тема хука из просьбы: «…с хуком про утро без кофе» - «утро без кофе». */
export { extractOverlayTopic };

export function hookTopic(text: string): string {
  const m = /(?:хук\w*\s+)?про\s+(.+)$/iu.exec(text.replace(/\s+/g, " ").trim());
  return (m?.[1] ?? "").replace(/[.!?]+$/u, "").trim().slice(0, 60);
}

/**
 * Варианты хука в чате - заглушка без генерации (этап 1: платные генерации не подключаем).
 * Сценарный - 3 абзаца через пустую строку, как хранит заготовка.
 */
export function stubHookSuggestions(topic: string, mode: HookMode): string[] {
  const clean = topic.trim();
  if (mode === "scenario") {
    if (!clean) {
      return [
        "Планы на этот день были одни. Реальность - вот она.\n\nСначала всё выглядело спокойно, а потом пошло вообще не по сценарию.\n\nУ тебя так же бывает?",
        "Когда решил сделать всё по-быстрому и без лишних заморочек.\n\nИтог удивил даже меня самого.\n\nНапиши, как выходишь из таких ситуаций.",
        "Честно: раньше я вообще не верил, что так бывает.\n\nПока не проверил на себе в живой ситуации.\n\nНапиши в комментариях, что думаешь.",
      ];
    }
    return [
      `Что важно знать про ${clean} с самого начала.\n\nПоказываю главную деталь без лишней теории.\n\nСохрани, чтобы не потерять.`,
      `Частая ошибка, когда речь идёт про ${clean}.\n\nКак сделать проще и понятнее с первого шага.\n\nПодробности - в описании.`,
      `Короткий разбор: как подойти к теме «${clean}».\n\nНа чём держится результат на практике.\n\nНапиши в комментариях свой вариант.`,
    ];
  }
  return adaptLibraryHooksFallback(clean ? `про ${clean}` : "", "ru");
}

/** Что рисовать поверх подложки на живом превью: простой - одна плашка, сценарный - до 3 абзацев. */
export function previewParagraphs(text: string, mode: HookMode): string[] {
  const clean = text.replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  if (mode === "simple") return [clean.replace(/\s+/g, " ")];
  return scenarioScreenParagraphs(clean, 3);
}

/** Пример текста для превью, пока своих вариантов ещё нет. */
export function samplePreviewText(mode: HookMode): string {
  return stubHookSuggestions("", mode)[0]!;
}

export type ProjectStage = "draft" | "building" | "review";

/** Общий статус проекта для «Цеха» и чата. */
export function projectStage(draft: Pick<WorkshopDraft, "status">): ProjectStage {
  if (draft.status === "building") return "building";
  if (draft.status === "built") return "review";
  return "draft";
}

/**
 * Текущий проект чата: самая свежая несобранная (или собирающаяся) заготовка, начатая в чате,
 * иначе - самая свежая из «Цеха». Так чат подхватывает проект, начатый в разделе, и наоборот.
 */
export function currentProject(
  drafts: readonly WorkshopDraft[],
  preferId?: string | null,
): WorkshopDraft | null {
  if (preferId) {
    const hit = drafts.find((d) => d.id === preferId);
    if (hit) return hit;
  }
  const live = drafts
    .filter((d) => d.status !== "built")
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return live.find(isChatProject) ?? live[0] ?? null;
}

/** Заголовок чата «Видео с подложкой» в «Мои чаты»: «Видео с подложкой · короткая тема». */
export function podlozhkaChatTitle(topic: string, lang: "ru" | "en" = "ru"): string {
  const base = lang === "en" ? "Backing video" : "Видео с подложкой";
  const clean = topic.replace(/\s+/g, " ").replace(/[—–]/g, "-").trim();
  if (!clean || clean === base) return base;
  const short = clean.length > 48 ? clean.slice(0, 47).trimEnd() + "…" : clean;
  return base + " · " + short;
}
