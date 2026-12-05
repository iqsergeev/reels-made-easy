/**
 * Этапы роликов в «Цехе» (2.0): одна понятная метка на карточку.
 * Своих статусов у этапов нет - всё выводится из того, что уже лежит в базе:
 * - «Производится»: заготовка в сборке (workshop_drafts.status = building) или партия в очереди / в монтаже;
 * - «Ждёт проверки»: ролик собран, но человек ещё не нажал «Подтвердить» (reel_batch_outputs.approved_at пустой, 0061);
 * - «В библиотеке»: ролик подтверждён и ушёл в «Библиотеку». Публикация - отдельный шаг в «Медиаплане».
 * До миграции 0061 (поля approved нет) - как раньше: подтверждён, если ушёл в очередь публикации.
 * Процента сборки воркер не отдаёт, поэтому у «Производится» только реальная стадия (очередь / монтаж), без чисел.
 */
import type { CalendarReelKind } from "./calendar-reel-kind";
import type { WorkshopDraft } from "./workshop-drafts";

export type WorkshopStage = "producing" | "ready" | "approved";

/** Что сейчас происходит с роликом в производстве - честно, по статусу партии. */
export type ProducingStep = "writing" | "queued" | "montage";

/** Готовые ролики показываем в «Цехе» трое суток, дальше они живут в «Библиотеке». */
export const WORKSHOP_RECENT_MS = 72 * 60 * 60 * 1000;
/** Больше карточек готовых роликов в «Цехе» не держим. */
export const WORKSHOP_READY_MAX = 48;

const APPROVED_STATES = new Set(["scheduled", "publishing", "published"]);

type PublishView = {
  publishStatus: string;
  publications?: readonly { status: string }[] | undefined;
  /** Подтверждён в «Цехе» (0061). Нет поля - миграции ещё нет. */
  approved?: boolean | undefined;
};

/** Собранный ролик: подтверждён кнопкой (или автоподтверждением). До 0061 - ушёл в очередь публикации или вышел. */
export function outputStage(item: PublishView): Exclude<WorkshopStage, "producing"> {
  if (typeof item.approved === "boolean") return item.approved ? "approved" : "ready";
  if (APPROVED_STATES.has(item.publishStatus)) return "approved";
  if ((item.publications ?? []).some((row) => APPROVED_STATES.has(row.status))) return "approved";
  return "ready";
}

/** Стадия по статусу партии: processing - монтаж, остальное в работе - очередь. */
export function batchStep(status: string | undefined): ProducingStep {
  return status === "processing" ? "montage" : "queued";
}

type BatchView = { id: string; status: string; kind: CalendarReelKind; createdAt: string };
type ItemView = PublishView & {
  id: string;
  kind: CalendarReelKind;
  url: string;
  createdAt?: string | undefined;
  scheduledFor: string;
};

export type WorkshopReel<I extends ItemView = ItemView> =
  | {
      key: string;
      stage: "producing";
      step: ProducingStep;
      draft: WorkshopDraft;
      batchId: string | null;
    }
  | { key: string; stage: "producing"; step: ProducingStep; draft: null; batchId: string }
  | { key: string; stage: "ready" | "approved"; item: I };

/** Ролики «Цеха» (вкладка с подложками) - без охватных, экспертных и нарезки. */
function isWorkshopKind(kind: CalendarReelKind): boolean {
  return kind === "regular";
}

function isRecent(createdAt: string | undefined, nowMs: number): boolean {
  const born = Date.parse(createdAt ?? "");
  return Number.isFinite(born) && nowMs - born < WORKSHOP_RECENT_MS;
}

/**
 * Список «Цеха»: сначала то, что производится, затем ждущие проверки.
 * Ждущие проверки висят, пока человек их не подтвердит (без срока). Подтверждённые уходят в «Библиотеку»:
 * в «Цехе» остаются только что подтверждённые в этой сессии (justApproved), с пометкой и ссылкой.
 * Партия без заготовки (например, автопилот) - одна карточка «Производится» на партию.
 */
export function workshopReels<I extends ItemView>({
  drafts,
  batches,
  items,
  nowMs,
  justApproved,
}: {
  drafts: readonly WorkshopDraft[];
  batches: readonly BatchView[];
  items: readonly I[];
  nowMs: number;
  justApproved?: ReadonlySet<string>;
}): WorkshopReel<I>[] {
  const batchById = new Map(batches.map((b) => [b.id, b]));
  const building = drafts.filter((d) => d.status === "building");
  const covered = new Set(building.map((d) => d.batchId).filter((id): id is string => Boolean(id)));

  const producing: WorkshopReel<I>[] = [
    ...building.map((d) => ({
      key: `draft-${d.id}`,
      stage: "producing" as const,
      step: batchStep(d.batchId ? batchById.get(d.batchId)?.status : undefined),
      draft: d,
      batchId: d.batchId,
    })),
    ...batches
      .filter((b) => isWorkshopKind(b.kind) && !covered.has(b.id))
      .map((b) => ({
        key: `batch-${b.id}`,
        stage: "producing" as const,
        step: batchStep(b.status),
        draft: null,
        batchId: b.id,
      })),
  ];

  const built = items
    .filter((it) => isWorkshopKind(it.kind) && it.url)
    .map((item) => ({ key: `out-${item.id}`, stage: outputStage(item), item }))
    .filter((r) =>
      r.item.approved === false
        ? true
        : r.item.approved === true
          ? Boolean(justApproved?.has(r.item.id))
          : isRecent(r.item.createdAt, nowMs),
    )
    .sort((a, b) => Date.parse(b.item.createdAt ?? "") - Date.parse(a.item.createdAt ?? ""))
    .slice(0, WORKSHOP_READY_MAX);

  return [
    ...producing,
    ...built.filter((r) => r.stage === "ready"),
    ...built.filter((r) => r.stage === "approved"),
  ];
}

/** Сколько роликов «Цеха» за трое суток ушло в «Библиотеку» (подтверждены кнопкой или сами). */
export function recentApprovedCount(
  items: readonly Pick<ItemView, "kind" | "url" | "createdAt" | "approved">[],
  nowMs: number,
): number {
  return items.filter(
    (it) => it.approved === true && isWorkshopKind(it.kind) && it.url && isRecent(it.createdAt, nowMs),
  ).length;
}

/** Сколько карточек в каждом этапе - для счётчиков над списком. */
export function stageCounts(
  reels: readonly { stage: WorkshopStage }[],
): Record<WorkshopStage, number> {
  const out: Record<WorkshopStage, number> = { producing: 0, ready: 0, approved: 0 };
  for (const r of reels) out[r.stage] += 1;
  return out;
}
