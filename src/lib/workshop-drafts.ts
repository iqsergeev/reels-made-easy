/**
 * «Цех»: заготовки роликов, которые ещё не собраны (миграция 0054, public.workshop_drafts).
 * Заготовка = подложка + текст на видео + описание + кодовое слово + что получит подписчик.
 * «Собрать ролик» ставит её в обычную очередь сборки, готовый ролик уходит в «Мой контент».
 * Здесь только чистые правила: типы, лимиты, очистка полей и статусы.
 */
import {
  CODE_WORD_REWARD_MAX,
  DEFAULT_CODE_WORD,
  HOOK_TEXT_MAX,
  codeWordCall,
  stripCodeWordCall,
  optionalCodeWord,
  optionalReward,
  sanitizeDashes,
} from "./hook-text";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";
import { UPLOAD_MAX } from "./upload-limits";
import { cleanScenarioText } from "./scenario-samples";
import { humanizeCaption, humanizeHook } from "./humanize-text";
import { parseTextStyle, type TextStyle } from "./text-style";
import { hasNativeWorkshopReview } from "./workshop-review-marker";

/** Сколько несобранных заготовок может лежать в цехе у одного человека. */
export const WORKSHOP_DRAFTS_MAX = 30;
/** Сколько заготовок добавляем за раз (как подложек в одной сборке хуков). */
export const WORKSHOP_ADD_MAX = 10;
/** Сколько заготовок уходит в одну сборку (лимит очереди роликов с заголовками). */
export const WORKSHOP_BUILD_CHUNK = UPLOAD_MAX;
/** Собранные заготовки показываем ещё сутки строкой «уже в библиотеке». */
export const WORKSHOP_BUILT_SHOW_MS = 24 * 60 * 60 * 1000;

export type WorkshopDraftStatus = "draft" | "building" | "built";

export type WorkshopDraft = {
  id: string;
  path: string;
  name: string;
  size: number;
  contentType: string;
  hookText: string;
  caption: string;
  codeWord: string;
  reward: string;
  status: WorkshopDraftStatus;
  batchId: string | null;
  /** Последняя сборка не удалась - заготовка снова ждёт сборки. */
  failed: boolean;
  builtAt: string | null;
  createdAt: string;
  /** Exact optimistic revision for the native backing review. */
  updatedAt?: string | undefined;
  nativeReview?: true | undefined;
  /** Кодовое слово, оффер и описание ещё не подобраны (0055). */
  autofillPending: boolean;
  /** simple - обычный хук, scenario - сценарный ролик по образцам: 3 абзаца + описание (0057). */
  style?: WorkshopDraftStyle | undefined;
  /** Нажато «Собрать», но в очередь сборки заготовка ещё не ушла - после перезагрузки её довозим (0082). */
  buildRequested?: boolean | undefined;
  /** Фон и выравнивание текста на ролике (0083). Нет - прежний вид. */
  textStyle?: Partial<TextStyle> | null | undefined;
};

export type WorkshopDraftStyle = "simple" | "scenario";

export type WorkshopDraftRow = {
  id: string;
  object_path: string;
  file_name: string;
  file_size: number | string;
  content_type: string;
  hook_text: string | null;
  caption: string | null;
  code_word: string | null;
  code_word_reward: string | null;
  status: string;
  batch_id: string | null;
  last_error: string | null;
  built_at: string | null;
  created_at: string;
  updated_at?: string | null;
  autofill_done?: boolean | null;
  reel_style?: string | null;
  /** 0082: когда нажали «Собрать». До миграции поля нет. */
  build_requested_at?: string | null;
  text_style?: unknown;
};

export type WorkshopDraftPatch = {
  hookText?: string | undefined;
  caption?: string | undefined;
  codeWord?: string | undefined;
  reward?: string | undefined;
};

/** Текст на видео: короткие тире, без лишних пробелов, не длиннее лимита хука. */
export function cleanHookText(raw: string | null | undefined): string {
  const normalized = (raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (/\n\s*\n/.test(normalized)) {
    const parts = normalized
      .split(/\n\s*\n/)
      .map((p) => humanizeHook(sanitizeDashes(p.replace(/\s+/g, " ").trim())))
      .filter(Boolean)
      .slice(0, 2);
    if (parts.length >= 2) {
      return parts.join("\n\n").slice(0, HOOK_TEXT_MAX);
    }
  }
  return humanizeHook(sanitizeDashes(normalized.replace(/\s+/g, " ").trim())).slice(0, HOOK_TEXT_MAX);
}

/** Описание (подпись к посту): короткие тире, переносы строк сохраняем. */
export function cleanCaption(raw: string | null | undefined): string {
  return humanizeCaption(
    sanitizeDashes(
      (raw ?? "")
        .replace(/\r\n?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    ),
  ).slice(0, SCENARIO_CAPTION_MAX);
}

/** Поля заготовки в том виде, в каком их пишем в базу. Пустое слово - ролик без кодового слова. */
export function cleanDraftPatch(
  patch: WorkshopDraftPatch,
  style: WorkshopDraftStyle = "simple",
): Record<string, string> {
  const out: Record<string, string> = {};
  if (patch.hookText !== undefined)
    out["hook_text"] =
      style === "scenario" ? cleanScenarioText(patch.hookText) : cleanHookText(patch.hookText);
  if (patch.caption !== undefined) out["caption"] = cleanCaption(patch.caption);
  if (patch.codeWord !== undefined) out["code_word"] = optionalCodeWord(patch.codeWord);
  if (patch.reward !== undefined)
    out["code_word_reward"] = optionalReward(patch.reward).slice(0, CODE_WORD_REWARD_MAX);
  return out;
}

function asStatus(raw: string): WorkshopDraftStatus {
  return raw === "building" || raw === "built" ? raw : "draft";
}

export function draftFromRow(row: WorkshopDraftRow): WorkshopDraft {
  return {
    id: row.id,
    path: row.object_path,
    name: row.file_name,
    size: Number(row.file_size) || 0,
    contentType: row.content_type,
    hookText: row.hook_text ?? "",
    caption: row.caption ?? "",
    codeWord: row.code_word ?? "",
    reward: row.code_word_reward ?? "",
    status: asStatus(row.status),
    batchId: row.batch_id,
    failed: Boolean(row.last_error),
    builtAt: row.built_at,
    createdAt: row.created_at,
    ...(row.updated_at ? { updatedAt: row.updated_at } : {}),
    ...(hasNativeWorkshopReview(row.text_style) ? { nativeReview: true as const } : {}),
    autofillPending: row.status === "draft" && row.autofill_done === false,
    style: row.reel_style === "scenario" ? "scenario" : "simple",
    buildRequested: row.status === "draft" && Boolean(row.build_requested_at),
    textStyle: parseTextStyle(row.text_style),
  };
}

/**
 * Что стало с заготовкой в сборке по статусу партии.
 * ready - ролик готов (built); failed или партии больше нет - снова ждёт сборки; иначе - всё ещё собирается.
 */
export function draftAfterBatch(
  batchStatus: string | null | undefined,
): "built" | "draft" | "building" {
  if (batchStatus === "ready") return "built";
  if (batchStatus === "failed" || batchStatus == null) return "draft";
  return "building";
}

/** Можно ли собирать: на видео должен быть текст. */
export function draftReady(draft: Pick<WorkshopDraft, "hookText" | "status">): boolean {
  return draft.status === "draft" && cleanHookText(draft.hookText).length > 0;
}

/** Собранные за последние сутки - строкой «уже в библиотеке», остальные собранные не показываем. */
export function visibleDrafts(drafts: readonly WorkshopDraft[], nowMs: number): WorkshopDraft[] {
  return drafts.filter(
    (d) =>
      d.status !== "built" ||
      (d.builtAt != null && nowMs - Date.parse(d.builtAt) < WORKSHOP_BUILT_SHOW_MS),
  );
}

/** Почему сервер не принял «Подтвердить и собрать» (идёт в лог и в ответ, чтобы отказ не был тихим). */
export type WorkshopBuildReason =
  | "unpack_required"
  | "payment_required"
  | "hooks_limit"
  | "nothing_to_build"
  | "claim_failed"
  | "queue_refused";

/** Бесплатный тариф: на подложку один ролик. Какие заготовки из набора упрутся в это правило. */
export function splitReusedBackings(
  drafts: readonly { id: string; path: string }[],
  usedPaths: Iterable<string>,
): { allowed: string[]; reused: string[] } {
  const used = new Set(usedPaths);
  const seen = new Set<string>();
  const allowed: string[] = [];
  const reused: string[] = [];
  for (const d of drafts) {
    if (used.has(d.path) || seen.has(d.path)) reused.push(d.id);
    else allowed.push(d.id);
    seen.add(d.path);
  }
  return { allowed, reused };
}

/** Режем список id на сборки по WORKSHOP_BUILD_CHUNK. */
export function buildChunks<T>(items: readonly T[], size: number = WORKSHOP_BUILD_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Сколько заготовок дописываем за один вызов генерации. */
export const WORKSHOP_AUTOFILL_BATCH = 10;

/** Сколько вариантов хука-заголовка показываем на одну подложку: человек выбирает один, ролик остаётся один. */
export const HOOK_VARIANTS_PER_BACKING = 3;

/**
 * Режем общий список хуков на группы по подложкам.
 * Без повторов, сначала по одному на каждую подложку, потом второй и третий вариант - чтобы при нехватке
 * ни одна подложка не осталась пустой, пока есть хотя бы один уникальный хук.
 */
export function splitHookVariants(
  hooks: readonly string[],
  backingCount: number,
  perBacking = HOOK_VARIANTS_PER_BACKING,
): string[][] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of hooks) {
    const hook = cleanHookText(raw);
    if (!hook) continue;
    const key = hook.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(hook);
  }
  const n = Math.max(0, backingCount);
  const out: string[][] = Array.from({ length: n }, () => []);
  let i = 0;
  for (let round = 0; round < perBacking; round++) {
    for (let b = 0; b < n && i < unique.length; b++) {
      out[b]!.push(unique[i++]!);
    }
  }
  return out;
}

export type DraftExtras = { codeWord: string; reward: string; caption: string };

/** Описание без призыва: короткие тире, без хвостового «напиши слово», без хэштегов в конце. */
function captionBody(raw: string): string {
  return cleanCaption(
    stripCodeWordCall(sanitizeDashes(raw ?? "")).replace(/(\s#[\p{L}\p{N}_]+)+\s*$/u, ""),
  );
}

/**
 * Готовые поля заготовки из ответа генерации: слово капсом, оффер, подпись + призыв
 * «Напиши «СЛОВО» в комментарии - пришлю …». Уже вписанное человеком слово не меняем.
 * Генерация не ответила - запасной вариант: слово профиля или ГАЙД и общий оффер.
 */
export function composeDraftExtras(
  raw: Partial<DraftExtras> | null | undefined,
  opts: { lang: "ru" | "en"; tone: "ty" | "vy"; keepWord?: string; fallbackWord?: string },
): DraftExtras {
  const word =
    optionalCodeWord(opts.keepWord) ||
    optionalCodeWord(raw?.codeWord) ||
    optionalCodeWord(opts.fallbackWord) ||
    DEFAULT_CODE_WORD;
  const reward =
    optionalReward((raw?.reward ?? "").replace(/[.!]+$/u, "")) ||
    (opts.lang === "en" ? "a short guide on this topic" : "короткий гайд по теме");
  const body = captionBody(raw?.caption ?? "");
  const call = codeWordCall(word, opts.lang, opts.tone, reward);
  const caption = cleanCaption(body ? `${body}\n\n${call}` : call);
  return { codeWord: word, reward: reward.slice(0, CODE_WORD_REWARD_MAX), caption };
}

/**
 * Поменялось кодовое слово или оффер - меняем их и в готовом описании (если там стоял прежний вариант),
 * чтобы призыв не разъехался с полями. Свой текст человека не трогаем.
 */
export function retargetCaption(
  caption: string,
  from: { word: string; reward: string },
  to: { word: string; reward: string },
): string {
  let next = caption;
  if (from.word && to.word && from.word !== to.word)
    next = next
      .split(`«${from.word}»`)
      .join(`«${to.word}»`)
      .split(`“${from.word}”`)
      .join(`“${to.word}”`);
  if (from.reward && to.reward && from.reward !== to.reward)
    next = next.split(from.reward).join(to.reward);
  return next;
}
