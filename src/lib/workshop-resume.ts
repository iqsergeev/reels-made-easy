/**
 * «Цех» (1.391): сборка переживает перезагрузку страницы.
 *
 * Раньше цепочка «Собрать» жила только в браузере: тексты на видео -> описания -> отправка в сборку.
 * Перезагрузка обрывала её после того, как заготовки уже записались в базу: они тихо оставались
 * «без сборки», а карточка «Производится» исчезала. Теперь «нажато Собрать» пишется в базу
 * (workshop_drafts.build_requested_at, 0082), и страница сама доводит такие заготовки до сборки.
 * Партию, которую воркер взял и не закрыл, через WORKSHOP_PROCESSING_STALE_MS помечаем сбоем
 * (reel_batches.processing_started_at, 0082): у сбоя есть кнопка «Собрать заново».
 */
import { draftReady } from "./workshop-drafts";
import type { WorkshopDraft } from "./workshop-drafts";

/** Сколько партия может быть «в монтаже», прежде чем считаем, что воркер её потерял. */
export const WORKSHOP_PROCESSING_STALE_MS = 45 * 60 * 1000;
/** «Собрать» нажато, а в очередь заготовка так и не ушла: дольше этого не ждём, помечаем сбоем. */
export const WORKSHOP_REQUEST_STALE_MS = 30 * 60 * 1000;
/** Заготовка «в сборке» без партии: запрос, который брал её в работу, оборвался. */
export const WORKSHOP_BUILDING_NO_BATCH_MS = 4 * 60 * 1000;

function age(iso: string | null | undefined, nowMs: number): number | null {
  const at = Date.parse(iso ?? "");
  return Number.isFinite(at) ? nowMs - at : null;
}

/** Партия в «processing» дольше срока - воркер её потерял. Без отметки времени не трогаем. */
export function isStaleProcessing(startedAt: string | null | undefined, nowMs: number): boolean {
  const old = age(startedAt, nowMs);
  return old !== null && old > WORKSHOP_PROCESSING_STALE_MS;
}

/** Просьба «Собрать» зависла: заготовка в базе есть, а в сборку так и не ушла. */
export function isStaleRequest(requestedAt: string | null | undefined, nowMs: number): boolean {
  const old = age(requestedAt, nowMs);
  return old !== null && old > WORKSHOP_REQUEST_STALE_MS;
}

/** «В сборке» без партии дольше срока - запрос оборвался, заготовку возвращаем с пометкой сбоя. */
export function isStaleBuildingWithoutBatch(
  updatedAt: string | null | undefined,
  createdAt: string,
  nowMs: number,
): boolean {
  const old = age(updatedAt ?? createdAt, nowMs);
  return old !== null && old > WORKSHOP_BUILDING_NO_BATCH_MS;
}

/** Заготовки, которые человек просил собрать, а страница не довела: после перезагрузки их надо отправить. */
export function resumableDraftIds(drafts: readonly WorkshopDraft[]): string[] {
  return drafts.filter((d) => d.buildRequested === true && draftReady(d)).map((d) => d.id);
}

/** Не собралось: заготовка вернулась с пометкой сбоя и ждёт «Собрать заново» (текст у неё есть). */
export function failedDrafts(drafts: readonly WorkshopDraft[]): WorkshopDraft[] {
  return drafts.filter((d) => d.status === "draft" && d.failed && !d.buildRequested && draftReady(d));
}
