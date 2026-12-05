import { useState } from "react";
import { CheckCircle2, Clock, Film, LoaderCircle, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { ReachBacking } from "@/lib/reach-section.functions";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { lockedNetworks, withoutLocked } from "@/lib/account-addons";
import {
  publishButtonState,
  publishErrorMessage,
  type PlatformPublication,
} from "@/lib/publish-status";
import { isPublishedReel } from "@/lib/ready-archive";
import { formatSlotTime } from "@/lib/calendar-slots";
import { hookForVideo } from "@/lib/hook-text";
import {
  stageCounts,
  type ProducingStep,
  type WorkshopReel,
  type WorkshopStage,
} from "@/lib/workshop-stages";
import { BackingThumb } from "./BackingThumb";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { PublishTargetsDialog } from "./PublishTargetsDialog";
import { errorLabels } from "./CalendarReelCard";
import { usePublishAccess } from "./publish-access-context";
import { useReelsModeDefault } from "./reels-mode-context";
import { VideoOptionsPicker, useResolvedVideoOptions, useVideoSummary } from "./VideoOptionsPicker";
import { setReelVideoOptions } from "@/lib/workshop-drafts.functions";
import { useServerFn } from "@tanstack/react-start";
import type { VideoOptions } from "@/lib/video-mode";

const EMPTY_PUBLICATIONS: PlatformPublication[] = [];

export type WorkshopPublish = (p: {
  id: string;
  batchId: string;
  platforms: PublishNetwork[];
  accountIds?: string[];
  mode: "now" | "schedule";
  music?: MusicChoice;
  reels?: InstagramReelsSetting;
}) => Promise<{ ok: true } | { ok: false; error: string }>;

type Reel = WorkshopReel<CabinetCalendarItem>;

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
        stage === "producing" && "bg-black/70 text-white",
        stage === "ready" && "bg-peach text-peach-foreground ring-1 ring-black/10",
        stage === "approved" && "bg-emerald-600 text-white",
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
 * Список «Цеха»: каждый ролик в производстве с меткой этапа. Производится - живая анимация и
 * реальная стадия (очередь / монтаж), без выдуманных процентов. Готовый ролик подтверждают
 * крупной кнопкой: он встаёт в очередь публикации на свой слот расписания (тот же publishOutputs, что в «Библиотеке»).
 */
export function WorkshopReelsList({
  reels,
  pending = [],
  backings,
  connected,
  onPublish,
  onOpenProfile,
  onOpenLibrary,
  music,
}: {
  reels: readonly Reel[];
  /** Подложки, для которых прямо сейчас пишутся тексты (ещё до сборки). */
  pending?: readonly ReachBacking[];
  backings: ReadonlyMap<string, ReachBacking>;
  connected: ConnectedNetworks;
  onPublish?: WorkshopPublish | undefined;
  onOpenProfile?: (() => void) | undefined;
  onOpenLibrary?: (() => void) | undefined;
  music?: InstagramMusicApi | undefined;
}) {
  const t = useT();
  const f = t.workshopFlow;
  const counts = stageCounts(reels);
  counts.producing += pending.length;
  const total = reels.length + pending.length;

  return (
    <section
      className="mt-8 min-w-0"
      aria-labelledby="workshop-list-title"
      data-testid="workshop-list"
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
        <h3 id="workshop-list-title" className="text-[22px] leading-tight sm:text-[24px]">
          {f.listTitle}
        </h3>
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
          </ul>
        )}
      </div>

      {total === 0 ? (
        <div
          className="mt-3 flex min-w-0 flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground"
          data-testid="workshop-list-empty"
        >
          <Sparkles className="size-5 shrink-0" aria-hidden="true" />
          <p className="min-w-0">{f.listEmpty}</p>
          <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs" aria-hidden="true">
            <li>
              <StageBadge stage="producing" />
            </li>
            <li>→</li>
            <li>
              <StageBadge stage="ready" />
            </li>
            <li>→</li>
            <li>
              <StageBadge stage="approved" />
            </li>
          </ol>
        </div>
      ) : (
        <ul className="mt-3 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {pending.map((b) => (
            <li
              key={`pending-${b.path}`}
              className="min-w-0"
              data-testid="workshop-reel"
              data-stage="producing"
            >
              <ProducingCard backing={b} hook="" step="writing" />
            </li>
          ))}
          {reels.map((r) => (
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
                  connected={connected}
                  onPublish={onPublish}
                  onOpenProfile={onOpenProfile}
                  onOpenLibrary={onOpenLibrary}
                  music={music}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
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
          <span className="absolute inset-x-2 top-1/2 line-clamp-4 -translate-y-1/2 rounded-md bg-black/55 p-1.5 text-center text-[11px] font-semibold leading-tight text-white">
            {text}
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
  connected,
  onPublish,
  onOpenProfile,
  onOpenLibrary,
  music,
}: {
  item: CabinetCalendarItem;
  stage: "ready" | "approved";
  connected: ConnectedNetworks;
  onPublish?: WorkshopPublish | undefined;
  onOpenProfile?: (() => void) | undefined;
  onOpenLibrary?: (() => void) | undefined;
  music?: InstagramMusicApi | undefined;
}) {
  const t = useT();
  const f = t.workshopFlow;
  const [watching, setWatching] = useState(false);
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(false);
  const saveOptions = useServerFn(setReelVideoOptions);
  const [own, setOwn] = useState<VideoOptions | null>(item.videoOptions ?? null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsError, setOptionsError] = useState(false);
  const summary = useVideoSummary(own);
  const resolved = useResolvedVideoOptions(own);
  const accountReelsDefault = useReelsModeDefault();
  const publishAccess = usePublishAccess();
  const publications = item.publications ?? EMPTY_PUBLICATIONS;
  const locked = lockedNetworks(connected, publishAccess);
  const open = withoutLocked(connected, locked) as ConnectedNetworks;
  const canApprove = Boolean(
    onPublish && item.batchId && publishButtonState(open, publications) === "publish",
  );
  const noNetworks = !Object.values(connected).some(Boolean);
  const published = isPublishedReel(item);
  const when = item.scheduledFor
    ? `${new Date(item.scheduledFor).toLocaleDateString(t.locale, { day: "numeric", month: "short", timeZone: "Europe/Moscow" })}, ${formatSlotTime(item.scheduledFor, t.locale)}`
    : "";
  const hook = item.hook || "";
  // В окне «Подтвердить» режим уже выбран у самого ролика (иначе - значение аккаунта).
  const reelsDefault =
    accountReelsDefault || own?.mode
      ? { mode: resolved.mode, graduation: resolved.graduation }
      : undefined;

  async function changeOptions(next: VideoOptions) {
    const prev = own;
    setOwn(next);
    setOptionsError(false);
    try {
      const res = await saveOptions({ data: { outputId: item.id, options: next } });
      if (!res.ok) throw new Error(res.error);
    } catch {
      setOwn(prev);
      setOptionsError(true);
    }
  }

  async function approve(
    platforms: PublishNetwork[],
    track?: MusicChoice,
    reels?: InstagramReelsSetting,
    accountIds?: string[],
  ) {
    if (!onPublish || !item.batchId) return;
    if (!platforms.length) {
      setError(t.calendar.publishEmpty);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onPublish({
        id: item.id,
        batchId: item.batchId,
        platforms,
        ...(accountIds?.length ? { accountIds } : {}),
        mode: "schedule",
        ...(track ? { music: track } : {}),
        ...(reels ? { reels } : {}),
      });
      if (res.ok) setApproving(false);
      else setError(publishErrorMessage(res.error, errorLabels(t)));
    } catch {
      setError(t.calendar.publishError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setWatching(true)}
        aria-label={hook ? f.watchAria(hook) : t.calendar.watch}
        className="relative block aspect-[9/16] w-full overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ReelPosterPreview
          key={item.url}
          outputId={item.id}
          src={item.url}
          posterUrl={item.posterUrl}
          controls={false}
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
          <p className="line-clamp-2 min-w-0 break-words text-[13px] font-medium leading-snug">
            {hook}
          </p>
        )}
        <div className="min-w-0" data-testid="workshop-reel-options">
          <p className="break-words text-xs text-muted-foreground" data-testid="workshop-reel-options-summary">
            {summary}
          </p>
          {stage === "ready" && (
            <>
              <button
                type="button"
                className="mt-1 inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold underline underline-offset-2"
                aria-expanded={optionsOpen}
                onClick={() => setOptionsOpen((v) => !v)}
                data-testid="workshop-reel-options-toggle"
              >
                {t.videoOptions.change}
              </button>
            </>
          )}
        </div>
        {stage === "ready" ? (
          <>
            <Button
              type="button"
              variant="hero"
              className="h-12 w-full min-w-0 rounded-xl text-[14px]"
              onClick={() => {
                if (canApprove) setApproving(true);
                else setNote((v) => !v);
              }}
              data-testid="workshop-approve"
            >
              <CheckCircle2 aria-hidden="true" /> {f.approve}
            </Button>
            {note && !canApprove && (
              <div className="min-w-0 space-y-2 text-xs text-muted-foreground" role="status">
                <p>{noNetworks ? f.connectFirst : f.lockedNote}</p>
                {noNetworks && onOpenProfile ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-full whitespace-normal text-[13px]"
                    onClick={onOpenProfile}
                  >
                    {f.connect}
                  </Button>
                ) : onOpenLibrary ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-full whitespace-normal text-[13px]"
                    onClick={onOpenLibrary}
                  >
                    {f.openLibrary}
                  </Button>
                ) : null}
              </div>
            )}
          </>
        ) : (
          <p className="min-w-0 text-xs text-muted-foreground" data-testid="workshop-approved-note">
            {published ? f.published : when ? f.approvedAt(when) : f.approvedQueued}
          </p>
        )}
      </div>

      <Dialog open={optionsOpen} onOpenChange={setOptionsOpen}>
        <DialogContent
          className="max-h-[88dvh] w-[min(94vw,460px)] max-w-none gap-3 overflow-y-auto p-4 pt-10"
          aria-describedby={undefined}
          data-testid="workshop-reel-options-dialog"
        >
          <DialogTitle className="text-[18px]">{t.videoOptions.cardTitle}</DialogTitle>
          <VideoOptionsPicker own={own} onChange={(next) => void changeOptions(next)} idPrefix={`reel-${item.id}`} />
          {optionsError && (
            <p role="alert" className="text-sm text-destructive">
              {t.videoOptions.saveError}
            </p>
          )}
          <Button type="button" variant="hero" className="h-12 w-full rounded-xl" onClick={() => setOptionsOpen(false)}>
            {t.videoOptions.done}
          </Button>
        </DialogContent>
      </Dialog>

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
          {stage === "ready" && canApprove && (
            <Button
              type="button"
              variant="hero"
              className="h-12 w-full rounded-xl"
              onClick={() => {
                setWatching(false);
                setApproving(true);
              }}
            >
              <CheckCircle2 aria-hidden="true" /> {f.approve}
            </Button>
          )}
        </DialogContent>
      </Dialog>

      {canApprove && (
        <PublishTargetsDialog
          open={approving}
          onOpenChange={(next) => {
            setApproving(next);
            if (!next) setError(null);
          }}
          connected={open}
          locked={locked}
          publications={publications}
          mode="schedule"
          busy={busy}
          error={error}
          title={f.approveTitle}
          confirmLabel={f.approveConfirm}
          onConfirm={(platforms, track, reels, accountIds) =>
            void approve(platforms, track, reels, accountIds)
          }
          {...(reelsDefault ? { reelsDefault } : {})}
          {...(music ? { music } : {})}
        >
          {when ? <p className="text-sm text-muted-foreground">{f.approveHint(when)}</p> : null}
        </PublishTargetsDialog>
      )}
    </div>
  );
}
