/**
 * «Подложка» (этап 1): один проект на два входа - раздел «Цех» и чат с OKI.
 * Проект = заготовка workshop_drafts (0054): подложка + тип хука (reel_style simple/scenario)
 * + текст на видео + описание + статус. Чат не хранит копию: карточка в чате всегда читает
 * текущую заготовку, поэтому проект из чата виден в «Цехе», а правка в «Цехе» - в чате.
 * Здесь только чистые правила, без сети.
 */
import type { WorkshopDraft, WorkshopDraftStyle } from "./workshop-drafts";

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
    .replace(/[^\p{L}\p{N}._-]+/gu, "_")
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
        "Что здесь происходит в кадре - и почему это важно.\n\nКороткий разбор сути без лишней воды.\n\nНапиши в комментариях, как делаешь ты.",
        "Главная деталь, которую легко пропустить с первого раза.\n\nПоказываю на конкретном примере из видео.\n\nСохрани, чтобы вернуться к этому шагу.",
        "С чего начать, если хочешь такой же результат.\n\nОдин понятный шаг вместо сложных схем.\n\nПодробности - в описании под роликом.",
      ];
    }
    return [
      `Что важно знать про ${clean} с самого начала.\n\nПоказываю главную деталь без лишней теории.\n\nСохрани, чтобы не потерять.`,
      `Частая ошибка, когда речь идёт про ${clean}.\n\nКак сделать проще и понятнее с первого шага.\n\nПодробности - в описании.`,
      `Короткий разбор: как подойти к теме «${clean}».\n\nНа чём держится результат на практике.\n\nНапиши в комментариях свой вариант.`,
    ];
  }
  if (!clean) {
    return [
      "Главная деталь в этом видео, на которую стоит обратить внимание",
      "Короткий разбор: что здесь работает лучше всего",
      "Один простой шаг, с которого стоит начать",
    ];
  }
  return [
    `Главная деталь про ${clean}, которую часто упускают`,
    `Как проще подойти к теме «${clean}» - смотри в кадре`,
    `Если разбираешься с темой «${clean}» - сохрани этот ролик`,
  ];
}

/** Что рисовать поверх подложки на живом превью: простой - одна плашка, сценарный - до 3 абзацев. */
export function previewParagraphs(text: string, mode: HookMode): string[] {
  const clean = text.replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  if (mode === "simple") return [clean.replace(/\s+/g, " ")];
  return clean
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 3);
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
