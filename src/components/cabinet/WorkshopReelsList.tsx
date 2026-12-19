import { useCallback, useEffect, useRef, useState } from "react";
import { mediaPathKey } from "@/lib/saved-video";
import { AlertCircle, CheckCircle2, Clock, Film, Library, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { ReachBacking } from "@/lib/reach-section.functions";
import { CAPTION_MAX, calendarEditBlock } from "@/lib/calendar-caption";
import { hookForVideo } from "@/lib/hook-text";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import { HookStatText } from "./HookStatText";
import {
  stageCounts,
  type ProducingStep,
  type WorkshopReel,
  type WorkshopStage,
} from "@/lib/workshop-stages";
import { BackingThumb } from "./BackingThumb";
import { ReelPosterPreview } from "./ReelPosterPreview";

/** «Подтвердить» в «Цехе»: ролик уходит в «Мой контент», без публикации. */
export type WorkshopApprove = (
  id: string,
) => Promise<{ ok: true } | { ok: false; error: "notFound" | "notReady" | "save" }>;

/** Сохранение описания (тот же saveCalendarReelCaption, что в «Медиаплане»). */
export type WorkshopSaveCaption = (p: {
  id: string;
  caption: string;
  codeWord: string;
  reward: string;
}) => Promise<{ ok: true; caption: string } | { ok: false; error: string }>;

type Reel = WorkshopReel<CabinetCalendarItem>;

/** Хуки-заголовки и сценарные ролики собирает один продукт «С подложкой» - фильтр внутри списка. */
export type WorkshopStyleFilter = "all" | "hooks" | "scenario";

export function reelIsScenario(r: Reel): boolean {
  return "item" in r ? r.item.style === "scenario" : r.draft?.style === "scenario";
}

/** Метка этапа: одинаковая на карточке и в счётчиках над списком. */
export function StageBadge({ stage, className }: { stage: WorkshopStage; className?: string }) {
  const s = useT().workshopFlow.stage;
  const Icon = stage === "producing" ? LoaderCircle : stage === "ready" ? Clock : CheckCircle2;
  return (
    <span
      data-testid="workshop-stage-badge"
      data-stage={stage}
      className={cn(
        "inline-flex max-w-full items-start gap-1 rounded-xl px-2 py-1 text-left text-[11px] font-semibold leading-tight",
        stage === "producing" && "bg-[var(--pill)] text-foreground",
        stage === "ready" && "bg-muted text-foreground ring-1 ring-border",
        stage === "approved" && "bg-foreground text-background",
        className,
      )}
    >
      <Icon
        className={cn("mt-px size-3 shrink-0", stage === "producing" && "animate-spin")}
        aria-hidden="true"
      />
      <span className="min-w-0 break-words">{s[stage]}</span>
    </span>
  );
}

/**
 * Список «Цеха» - редактор: каждый ролик в производстве с меткой этапа. Производится - живая анимация и
 * реальная стадия (очередь / монтаж), без выдуманных процентов. Готовый ролик проверяют: смотрят видео,
 * правят описание и жмут «Подтвердить» - ролик уходит в «Мой контент». Публикации здесь нет:
 * окна «Куда опубликовать» и поста не будет, это отдельный шаг в «Медиаплане».
 */
export function WorkshopReelsList({
  reels,
  pending = [],
  backings,
  onApprove,
  onSaveCaption,
  captionEditable = true,
  onOpenLibrary,
  onOpenMediaplan,
  failed = [],
  onRebuild,
  rebuildBusy = null,
}: {
  reels: readonly Reel[];
  /** Не собралось: заготовки с пометкой сбоя. Из базы, поэтому видны и после перезагрузки. */
  failed?: readonly WorkshopDraft[];
  /** «Собрать заново» у карточки сбоя. Без него (идёт другая сборка) кнопка неактивна. */
  onRebuild?: ((id: string) => void) | undefined;
  /** id заготовок, которые прямо сейчас уходят в сборку. */
  rebuildBusy?: readonly string[] | null;
  /** Подложки, для которых прямо сейчас пишутся тексты (ещё до сборки). */
  pending?: readonly ReachBacking[];
  backings: ReadonlyMap<string, ReachBacking>;
  onApprove?: WorkshopApprove | undefined;
  onSaveCaption?: WorkshopSaveCaption | undefined;
  /** false - колонки caption ещё нет: описание не сохранить. */
  captionEditable?: boolean;
  onOpenLibrary?: (() => void) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const t = useT();
  const f = t.workshopFlow;
  const [styleFilter, setStyleFilter] = useState<WorkshopStyleFilter>("all");
  const scenarioCount = reels.filter(reelIsScenario).length;
  const hooksCount = reels.length - scenarioCount;
  const showFilter = scenarioCount > 0 && hooksCount > 0;
  const filter: WorkshopStyleFilter = showFilter ? styleFilter : "all";
  const shownReels =
    filter === "all" ? reels : reels.filter((r) => reelIsScenario(r) === (filter === "scenario"));
  const shownPending = filter === "all" ? pending : [];
  const shownFailed = failed.filter(
    (d) => filter === "all" || (d.style === "scenario") === (filter === "scenario"),
  );
  const counts = stageCounts(reels);
  counts.producing += pending.length;
  const total = reels.length + pending.length + failed.length;

  // Общая кнопка «Подтвердить все»: каждая карточка сама знает свою правку описания, поэтому
  // кнопка просит карточки подтвердить себя по очереди (описание сохраняется перед подтверждением).
  const approvers = useRef(new Map<string, () => Promise<boolean>>());
  const register = useCallback((id: string, fn: (() => Promise<boolean>) | null) => {
    if (fn) approvers.current.set(id, fn);
    else approvers.current.delete(id);
  }, []);
  const readyShown = shownReels.filter((r) => r.stage === "ready").length;
  const [bulkBusy, setBulkBusy] = useState(false);
  // Пока идёт общее подтверждение, оформление не прыгает: карточки подтверждаются по очереди, а кнопка остаётся.
  const bulk = Boolean(onApprove) && (readyShown > 1 || bulkBusy);
  const [bulkFailed, setBulkFailed] = useState(0);
  const approveAll = async () => {
    if (bulkBusy) return;
    setBulkBusy(true);
    setBulkFailed(0);
    let failed = 0;
    try {
      for (const fn of [...approvers.current.values()]) {
        const ok = await fn().catch(() => false);
        if (!ok) failed += 1;
      }
    } finally {
      setBulkFailed(failed);
      setBulkBusy(false);
    }
  };

  return (
    <section className="mt-8 min-w-0" aria-label={f.listTitle} data-testid="workshop-list">
      {/* Без заголовка «Ролики в цехе» (1.29x): сразу счётчики этапов и карточки. */}
      {total > 0 && (
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
          {total > 0 && (
            <ul
              className="flex min-w-0 flex-wrap gap-1.5 text-xs text-muted-foreground"
              aria-label={f.countsAria}
            >
              {(["producing", "ready", "approved"] as const).map((stage) =>
                counts[stage] ? (
                  <li
                    key={stage}
                    className="rounded-full border border-border bg-card px-2.5 py-1"
                    data-testid={`workshop-count-${stage}`}
                  >
                    {f.stage[stage]}:{" "}
                    <span className="font-semibold text-foreground">{counts[stage]}</span>
                  </li>
                ) : null,
              )}
              {failed.length > 0 && (
                <li
                  className="rounded-full border border-destructive/40 bg-card px-2.5 py-1 text-destructive"
                  data-testid="workshop-count-failed"
                >
                  {f.failedCard.count}: <span className="font-semibold">{failed.length}</span>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {showFilter && (
        <div
          role="radiogroup"
          aria-label={f.filterAria}
          className="mt-3 flex min-w-0 flex-wrap gap-2"
          data-testid="workshop-style-filter"
        >
          {(
            [
              ["all", f.filterAll, reels.length + pending.length],
              ["hooks", f.filterHooks, hooksCount],
              ["scenario", f.filterScenario, scenarioCount],
            ] as const
          ).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={filter === key}
              onClick={() => setStyleFilter(key)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold",
                filter === key
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card",
              )}
              data-testid={`workshop-style-${key}`}
            >
              {label}{" "}
              <span className={filter === key ? "opacity-80" : "text-muted-foreground"}>{n}</span>
            </button>
          ))}
        </div>
      )}

      {bulk && (
        <div className="mt-3 min-w-0" data-testid="workshop-approve-all-row">
          <Button
            type="button"
            variant="hero"
            className="h-12 w-full min-w-0 rounded-xl text-[14px] sm:w-auto sm:min-w-[260px]"
            disabled={bulkBusy}
            onClick={() => void approveAll()}
            data-testid="workshop-approve-all"
          >
            {bulkBusy ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 aria-hidden="true" />
            )}{" "}
            {bulkBusy ? f.approvingAll : f.approveAll(readyShown)}
          </Button>
          <p className="mt-1.5 min-w-0 text-[12px] leading-snug text-muted-foreground">
            {f.approveAllHint}
          </p>
          {bulkFailed > 0 && (
            <p role="alert" className="mt-1 min-w-0 text-xs text-destructive">
              {f.approveAllPartial(bulkFailed)}
            </p>
          )}
        </div>
      )}

      {total === 0 ? null : shownReels.length + shownPending.length + shownFailed.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="workshop-style-empty">
          {f.filterEmpty}
        </p>
      ) : (
        <ul className="mt-3 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shownPending.map((b) => (
            <li
              key={`pending-${b.path}`}
              className="min-w-0"
              data-testid="workshop-reel"
              data-stage="producing"
            >
              <ProducingCard backing={b} hook="" step="writing" />
            </li>
          ))}
          {shownFailed.map((d) => (
            <li key={`failed-${d.id}`} className="min-w-0" data-testid="workshop-reel" data-stage="failed">
              <FailedCard
                draft={d}
                backing={backings.get(d.path)}
                onRebuild={onRebuild}
                busy={Boolean(rebuildBusy?.includes(d.id))}
              />
            </li>
          ))}
          {shownReels.map((r) => (
            <li key={r.key} className="min-w-0" data-testid="workshop-reel" data-stage={r.stage}>
              {r.stage === "producing" ? (
                <ProducingCard
                  backing={r.draft ? backings.get(r.draft.path) : undefined}
                  hook={r.draft ? r.draft.hookText : ""}
                  scenario={r.draft?.style === "scenario"}
                  step={r.step}
                />
              ) : (
                <ReadyCard
                  item={r.item}
                  stage={r.stage}
                  onApprove={onApprove}
                  onSaveCaption={onSaveCaption}
                  captionEditable={captionEditable}
                  onOpenLibrary={onOpenLibrary}
                onOpenMediaplan={onOpenMediaplan}
                  bulk={bulk}
                  register={register}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FailedCard({
  draft,
  backing,
  onRebuild,
  busy,
}: {
  draft: WorkshopDraft;
  backing: ReachBacking | undefined;
  onRebuild: ((id: string) => void) | undefined;
  busy: boolean;
}) {
  const f = useT().workshopFlow;
  const scenario = draft.style === "scenario";
  const text = scenario ? (draft.hookText.split(/\n\s*\n/)[0] ?? "") : hookForVideo(draft.hookText);
  return (
    <div
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-destructive/40 bg-card"
      data-testid="workshop-failed-card"
    >
      <div className="relative aspect-[9/16] w-full overflow-hidden bg-muted">
        {backing ? (
          <BackingThumb backing={backing} className="opacity-60" />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground">
            <Film className="size-8" aria-hidden="true" />
          </span>
        )}
        <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)]">
          <span className="inline-flex max-w-full items-start gap-1 rounded-xl bg-destructive px-2 py-1 text-left text-[11px] font-semibold leading-tight text-destructive-foreground">
            <AlertCircle className="mt-px size-3 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{f.failedCard.badge}</span>
          </span>
        </span>
        {text && (
          <span className="absolute inset-x-2 top-1/2 line-clamp-4 -translate-y-1/2 overflow-hidden rounded-md bg-black/55 p-1.5 text-center text-[11px] font-semibold leading-tight text-white">
            {scenario ? text : <HookStatText text={text} />}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-end gap-2 p-3">
        <p role="alert" className="min-w-0 text-[13px] leading-snug text-muted-foreground">
          {f.failedCard.hint}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full min-w-0 gap-2 rounded-xl"
          disabled={!onRebuild || busy}
          onClick={() => onRebuild?.(draft.id)}
          data-testid="workshop-rebuild"
        >
          {busy ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <RotateCcw aria-hidden="true" />
          )}{" "}
          {busy ? f.failedCard.rebuilding : f.failedCard.rebuild}
        </Button>
      </div>
    </div>
  );
}

function ProducingCard({
  backing,
  hook,
  step,
  scenario = false,
}: {
  backing: ReachBacking | undefined;
  hook: string;
  step: ProducingStep;
  scenario?: boolean;
}) {
  const f = useT().workshopFlow;
  const text = scenario ? (hook.split(/\n\s*\n/)[0] ?? "") : hookForVideo(hook);
  return (
    <div
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
      aria-busy="true"
    >
      <div className="relative aspect-[9/16] w-full overflow-hidden bg-muted">
        {backing ? (
          <BackingThumb backing={backing} className="opacity-70" />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground">
            <Film className="size-8" aria-hidden="true" />
          </span>
        )}
        <span
          className="workshop-shimmer pointer-events-none absolute inset-0"
          aria-hidden="true"
        />
        <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)]">
          <StageBadge stage="producing" />
        </span>
        {text && (
          <span className="absolute inset-x-2 top-1/2 line-clamp-4 -translate-y-1/2 overflow-hidden rounded-md bg-black/55 p-1.5 text-center text-[11px] font-semibold leading-tight text-white">
            {scenario ? text : <HookStatText text={text} />}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-end gap-2 p-3">
        <p
          className="min-w-0 text-[13px] font-medium leading-snug"
          data-testid="workshop-step-text"
        >
          {f.step[step]}
        </p>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={f.step[step]}
          aria-valuetext={f.step[step]}
        >
          <div className="onb-indeterminate h-full w-1/3 rounded-full bg-foreground/70" />
        </div>
      </div>
    </div>
  );
}

function ReadyCard({
  item,
  stage,
  onApprove,
  onSaveCaption,
  captionEditable,
  onOpenLibrary,
  onOpenMediaplan,
  bulk = false,
  register,
}: {
  item: CabinetCalendarItem;
  stage: "ready" | "approved";
  /** Роликов на проверке несколько: подтверждение - одной общей кнопкой над списком, своей кнопки у карточки нет. */
  bulk?: boolean;
  register?: ((id: string, fn: (() => Promise<boolean>) | null) => void) | undefined;
  onApprove?: WorkshopApprove | undefined;
  onSaveCaption?: WorkshopSaveCaption | undefined;
  captionEditable: boolean;
  onOpenLibrary?: (() => void) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const t = useT();
  const f = t.workshopFlow;
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(item.caption);
  const [draft, setDraft] = useState(item.caption);
  const [editing, setEditing] = useState(false);
  const hook = item.hook || "";
  const scenario = item.style === "scenario";
  const locked = calendarEditBlock(item) !== null;
  const canEditCaption = Boolean(onSaveCaption) && captionEditable && !locked && stage === "ready";
  const dirty = draft.trim() !== saved.trim();

  async function approve(): Promise<boolean> {
    if (!onApprove || busy) return false;
    setBusy(true);
    setError(null);
    try {
      if (dirty && canEditCaption && onSaveCaption) {
        const res = await onSaveCaption({
          id: item.id,
          caption: draft,
          codeWord: item.codeWord,
          reward: item.reward,
        });
        if (!res.ok) {
          setError(f.captionError);
          return false;
        }
        setSaved(res.caption);
        setDraft(res.caption);
      }
      const res = await onApprove(item.id);
      if (!res.ok) {
        setError(res.error === "notReady" ? f.approveNotReady : f.approveError);
        return false;
      }
      setEditing(false);
      return true;
    } catch {
      setError(f.approveError);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const approveRef = useRef(approve);
  approveRef.current = approve;
  const registered = stage === "ready" && Boolean(onApprove);
  useEffect(() => {
    if (!register || !registered) return;
    register(item.id, () => approveRef.current());
    return () => register(item.id, null);
  }, [register, registered, item.id]);

  return (
    <div
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
      data-testid="workshop-ready-card"
    >
      <button
        type="button"
        onClick={() => setWatching(true)}
        aria-label={hook ? f.watchAria(hook) : t.calendar.watch}
        className="relative block aspect-[9/16] w-full overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ReelPosterPreview
          key={mediaPathKey(item.url)}
          outputId={item.id}
          src={item.url}
          posterUrl={item.posterUrl}
          controls={false}
          fallbackTitle={hook}
        />
        <span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/15">
          <span className="flex size-12 items-center justify-center rounded-full bg-black/70 text-white">
            <Play className="size-5 fill-current" aria-hidden="true" />
          </span>
        </span>
        <span className="pointer-events-none absolute left-2 top-2 z-[3] max-w-[calc(100%-1rem)]">
          <StageBadge stage={stage} />
        </span>
      </button>
      <div className="flex min-w-0 flex-1 flex-col justify-end gap-2 p-3">
        {hook && (
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {scenario ? f.scenarioLabel : f.hookLabel}
            </p>
            <p
              className={cn(
                "min-w-0 break-words text-[13px] font-medium leading-snug",
                scenario ? "line-clamp-6 whitespace-pre-line" : "line-clamp-3",
              )}
              data-testid="workshop-reel-hook"
            >
              {hook}
            </p>
          </div>
        )}
        <div className="min-w-0" data-testid="workshop-reel-caption">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {f.captionLabel}
          </p>
          {editing && canEditCaption ? (
            <Textarea
              value={draft}
              maxLength={CAPTION_MAX}
              rows={5}
              placeholder={f.captionPlaceholder}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={f.captionLabel}
              className="mt-1 min-h-28 w-full min-w-0 resize-y text-[13px]"
              data-testid="workshop-caption-input"
            />
          ) : (
            <p className="line-clamp-4 min-w-0 whitespace-pre-line break-words text-[13px] text-muted-foreground">
              {saved || "-"}
            </p>
          )}
          {stage === "ready" && canEditCaption && !editing && (
            <button
              type="button"
              className="mt-1 inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold underline underline-offset-2"
              onClick={() => setEditing(true)}
              data-testid="workshop-caption-edit"
            >
              {f.editCaption}
            </button>
          )}
          {stage === "ready" && locked && (
            <p className="mt-1 text-xs text-muted-foreground">{f.captionLocked}</p>
          )}
        </div>
        {stage === "ready" && editing && hook && (
          <p className="min-w-0 text-xs text-muted-foreground" data-testid="workshop-hook-note">
            {f.hookNote}
          </p>
        )}
        {stage === "ready" ? (
          <>
            {bulk ? (
              <p
                className="min-w-0 text-[11px] leading-snug text-muted-foreground"
                data-testid="workshop-approve-bulk-note"
              >
                {busy ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />{" "}
                    {f.approving}
                  </span>
                ) : (
                  f.approveBulkHint
                )}
              </p>
            ) : (
              <>
                <Button
                  type="button"
                  variant="hero"
                  className="h-12 w-full min-w-0 rounded-xl text-[14px]"
                  disabled={!onApprove || busy}
                  onClick={() => void approve()}
                  data-testid="workshop-approve"
                >
                  {busy ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" />
                  )}{" "}
                  {busy ? f.approving : f.approve}
                </Button>
                <p className="min-w-0 text-[11px] leading-snug text-muted-foreground">
                  {f.approveHint}
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="min-w-0 text-xs text-destructive">
                {error}
              </p>
            )}
          </>
        ) : (
          <div className="min-w-0 space-y-2" data-testid="workshop-approved-note">
            <p className="text-xs text-muted-foreground">{f.approvedNote}</p>
            {onOpenMediaplan && (
              <Button
                type="button"
                variant="default"
                className="h-11 w-full whitespace-normal rounded-xl bg-foreground text-[13px] text-background hover:bg-foreground/90"
                onClick={onOpenMediaplan}
                data-testid="workshop-open-mediaplan"
              >
                {t.locale.startsWith("en") ? "To Mediaplan & cover" : "В медиаплан и обложку"}
              </Button>
            )}
            {onOpenLibrary && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full whitespace-normal rounded-xl text-[13px]"
                onClick={onOpenLibrary}
              >
                {f.openLibrary}
              </Button>
            )}
          </div>
        )}
      </div>

      <Dialog open={watching} onOpenChange={setWatching}>
        <DialogContent
          className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
          <div className="aspect-[9/16] max-h-[70vh] w-full overflow-hidden rounded-md bg-black">
            {watching && (
              <ReelPosterPreview
                outputId={item.id}
                src={item.url}
                posterUrl={item.posterUrl}
                autoPlay
              />
            )}
          </div>
          {stage === "ready" && onApprove && !bulk && (
            <Button
              type="button"
              variant="hero"
              className="h-12 w-full rounded-xl"
              disabled={busy}
              onClick={() => {
                setWatching(false);
                void approve();
              }}
            >
              <CheckCircle2 aria-hidden="true" /> {f.approve}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
