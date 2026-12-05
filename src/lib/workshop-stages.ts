/**
 * Этапы роликов в «Цехе» (2.0): одна понятная метка на карточку.
 * Своих статусов у этапов нет - всё выводится из того, что уже лежит в базе:
 * - «Производится»: заготовка в сборке (workshop_drafts.status = building) или партия в очереди / в монтаже;
 * - «Готов к подтверждению»: ролик собран, но ещё не отправлен в публикацию (publish_status none / failed);
 * - «Подтверждён»: ролик стоит в очереди публикации или уже вышел (scheduled / publishing / published).
 * Процента сборки воркер не отдаёт, поэтому у «Производится» только реальная стадия (очередь / монтаж), без чисел.
 */
import type { CalendarReelKind } from "./calendar-reel-kind";
import type { WorkshopDraft } from "./workshop-drafts";

export type WorkshopStage = "producing" | "ready" | "approved";

/** Что сейчас происходит с роликом в производстве - честно, по статусу партии. */
export type ProducingStep = "writing" | "queued" | "montage";

/** Готовые ролики показываем в «Цехе» трое суток, дальше они живут в «Библиотеке». */
export const WORKSHOP_RECENT_MS = 72 * 60 * 60 * 1000;
/** Больше карточек готовых роликов в «Цехе» не держим: остальное - в «Библиотеке». */
export const WORKSHOP_READY_MAX = 24;

const APPROVED_STATES = new Set(["scheduled", "publishing", "published"]);

type PublishView = {
  publishStatus: string;
  publications?: readonly { status: string }[] | undefined;
};

/** Собранный ролик: подтверждён, если ушёл в очередь публикации хотя бы в одну сеть или уже вышел. */
export function outputStage(item: PublishView): Exclude<WorkshopStage, "producing"> {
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

/**
 * Список «Цеха»: сначала то, что производится, затем готовые к подтверждению, затем подтверждённые.
 * Партия без заготовки (например, автопилот) - одна карточка «Производится» на партию.
 */
export function workshopReels<I extends ItemView>({
  drafts,
  batches,
  items,
  nowMs,
}: {
  drafts: readonly WorkshopDraft[];
  batches: readonly BatchView[];
  items: readonly I[];
  nowMs: number;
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

  const recent = items
    .filter((it) => isWorkshopKind(it.kind) && it.url)
    .filter((it) => {
      const born = Date.parse(it.createdAt ?? "");
      return Number.isFinite(born) && nowMs - born < WORKSHOP_RECENT_MS;
    })
    .sort((a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? ""))
    .slice(0, WORKSHOP_READY_MAX)
    .map((item) => ({ key: `out-${item.id}`, stage: outputStage(item), item }));

  return [
    ...producing,
    ...recent.filter((r) => r.stage === "ready"),
    ...recent.filter((r) => r.stage === "approved"),
  ];
}

/** Сколько карточек в каждом этапе - для счётчиков над списком. */
export function stageCounts(
  reels: readonly { stage: WorkshopStage }[],
): Record<WorkshopStage, number> {
  const out: Record<WorkshopStage, number> = { producing: 0, ready: 0, approved: 0 };
  for (const r of reels) out[r.stage] += 1;
  return out;
}
