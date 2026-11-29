import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, LoaderCircle, Play, RotateCcw, Send, CalendarPlus, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import type { NicheId } from "@/lib/cabinet-content";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { getChatVideos, type ChatVideo, type ChatVideoBatch } from "@/lib/chat-videos.functions";
import { CHAT_JOBS_MAX, type ChatJob } from "@/lib/chat-jobs";
import { SOURCE_ACCEPT, sourceContentType } from "@/lib/upload-queue";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { ReachBacking } from "@/lib/reach-section.functions";
import type { BackingLibrary } from "./SharedBackings";
import { BackingThumb } from "./BackingThumb";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { SaveVideoLink } from "./SaveVideoLink";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { readableReelName } from "@/lib/saved-video";
import { PaywallCard } from "./PaywallCard";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { PublishTargetsDialog } from "./PublishTargetsDialog";
import { BotBubble, UserBubble } from "./OnboardingChat";
import { ChatVideoTimelineCtx } from "./chat-video-timeline-ctx";

/** Как часто спрашиваем статус роликов в работе. */
const POLL_MS = 8000;
/** Через сколько без обновления переподписываем ссылки (они живут час). */
const LINK_REFRESH_MS = 40 * 60 * 1000;
/** Сколько своих подложек показываем на выбор в чате. */
const PICK_MAX = 6;

export type ChatPublish = (p: {
  batchId: string;
  outputIds: string[];
  mode: "now" | "schedule";
  platforms: PublishNetwork[];
  accountIds?: string[];
}) => Promise<{ ok: true } | { ok: false; error: string }>;

export type ChatVideoFlowProps = {
  jobs: ChatJob[];
  setJobs: Dispatch<SetStateAction<ChatJob[]>>;
  store: BackingLibrary;
  /** Подложка из ленты под полем: новое «Создать видео» сразу собирается на ней. */
  chosenBacking?: string | null;
  onChosenUsed?: () => void;
  niche: NicheId | null;
  paid: boolean;
  email: string | null;
  /** Сколько роликов в сборке по подписке (для карточки оплаты). */
  total: number;
  subscriptionExpiresAt?: string | null;
  /** Подписчик нажал «Продлить»: показываем оплату и ему. */
  renewing?: boolean;
  onRenew?: () => void;
  /** Карточка подписки в чате открыта. */
  paywall: boolean;
  onPaywall: (open: boolean) => void;
  connected: ConnectedNetworks;
  onPublish: ChatPublish;
  /** Сборка поставлена в очередь: кабинет перечитывает своё состояние (демо-лимит, библиотека). */
  onQueued: () => void;
  onOpenProfile?: () => void;
  hidePaywall?: boolean;
  /** Готовых роликов у человека всего (из кабинета): после трёх - предложение подписки в чате. */
  readyReels?: number;
  /** Карточка «Сначала экспресс-распаковка» в ленте чата (ChatVideoFlow должен оставаться единственным ребёнком чата). */
  notice?: ReactNode;
  /** Родитель (чат) рендерит заказы в общей ленте; сюда передаёт всю колонку чата. */
  wrap?: ReactNode;
};


/**
 * Ролики прямо в чате: «Создать видео» под хуком → подложка (своя или новая загрузка) →
 * та же серверная сборка, что в «Студии» (createReelBatch и демо-лимит) →
 * ход сборки сообщениями → готовые видео карточками, выбор и публикация. Оплата лимита ведёт в раздел «Подписка».
 */
export function ChatVideoFlow(p: ChatVideoFlowProps) {
  const t = useT();
  const F = t.chatFlow;
  const { lang } = useLang();
  const queue = useServerFn(createReelBatch);
  const load = useServerFn(getChatVideos);
  const [batches, setBatches] = useState<Record<string, ChatVideoBatch>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [publishMode, setPublishMode] = useState<null | "now" | "schedule">(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lockedNote, setLockedNote] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);
  const paywallRef = useRef<HTMLDivElement>(null);
  const lastJobRef = useRef<HTMLDivElement>(null);
  const { jobs, setJobs, store } = p;

  const patchJob = useCallback(
    (key: string, patch: Partial<ChatJob>) =>
      setJobs((list) => list.map((j) => (j.key === key ? { ...j, ...patch } : j))),
    [setJobs],
  );

  const lastFetchRef = useRef(0);
  const batchIds = jobs.map((j) => j.batchId).filter((id): id is string => Boolean(id));
  const pendingIds = batchIds.filter((id) => {
    const st = batches[id]?.status;
    return !st || st === "queued" || st === "processing";
  });
  const idsKey = batchIds.join(",");
  const pendingKey = pendingIds.join(",");

  const fetchBatches = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      try {
        const res = await load({ data: { batchIds: ids.slice(-CHAT_JOBS_MAX) } });
        if (!res.ok) return;
        lastFetchRef.current = Date.now();
        setBatches((prev) => {
          const next = { ...prev };
          for (const b of res.batches) next[b.id] = b;
          return next;
        });
      } catch (e) {
        console.error("chat videos poll failed", e);
      }
    },
    [load],
  );

  // Первый раз - все ролики чата (ссылки подписаны на час), дальше - только те, что ещё в работе.
  useEffect(() => {
    void fetchBatches(idsKey ? idsKey.split(",") : []);
  }, [idsKey, fetchBatches]);
  useEffect(() => {
    if (!pendingKey) return;
    const ids = pendingKey.split(",");
    const id = setInterval(() => void fetchBatches(ids), POLL_MS);
    return () => clearInterval(id);
  }, [pendingKey, fetchBatches]);

  // Подписанные ссылки живут час: вернулся на вкладку позже - переподписываем, иначе превью и «Сохранить» протухнут.
  useEffect(() => {
    if (!idsKey) return;
    const refreshStale = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetchRef.current > LINK_REFRESH_MS) {
        void fetchBatches(idsKey.split(","));
      }
    };
    const timer = setInterval(refreshStale, 60_000);
    document.addEventListener("visibilitychange", refreshStale);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshStale);
    };
  }, [idsKey, fetchBatches]);

  // Готовый ролик: кабинет тоже обновляем (библиотека, демо-лимит).
  const readyCount = batchIds.filter((id) => batches[id]?.status === "ready").length;
  const onQueuedRef = useRef(p.onQueued);
  onQueuedRef.current = p.onQueued;
  const seenReady = useRef(readyCount);
  useEffect(() => {
    if (readyCount > seenReady.current) onQueuedRef.current();
    seenReady.current = readyCount;
  }, [readyCount]);

  // Подложка уже выбрана в ленте под полем: новое «Создать видео» собирается на ней без вопроса.
  const autoBuilt = useRef(new Set<string>());
  useEffect(() => {
    const job = jobs[jobs.length - 1];
    if (!job || job.stage !== "pick" || job.batchId || !p.chosenBacking || autoBuilt.current.has(job.key)) return;
    const backing = store.backings.find((b) => b.path === p.chosenBacking);
    if (!backing) return;
    autoBuilt.current.add(job.key);
    p.onChosenUsed?.();
    void build(job, backing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, p.chosenBacking, store.backings]);

  // Прокрутку к новым сообщениям делает сам чат (поле + лента подложек остаются внизу, ничего не наезжает).

  async function build(job: ChatJob, backing: Pick<ReachBacking, "path" | "name" | "size" | "contentType">) {
    patchJob(job.key, { stage: "queueing", error: undefined });
    try {
      const res = await queue({
        data: {
          assets: [
            {
              path: backing.path,
              name: backing.name.slice(0, 255) || "video.mp4",
              size: Math.max(1, backing.size),
              contentType: backing.contentType,
              hookText: job.hook,
              ...(job.caption ? { postCaption: job.caption } : {}),
            },
          ],
          niche: p.niche,
          lang,
        },
      });
      if (!res.ok) {
        if ("paymentRequired" in res && res.paymentRequired) {
          patchJob(job.key, { stage: "payment" });
          p.onPaywall(true);
        } else patchJob(job.key, { stage: "error", error: t.serverError(res.error) });
        return;
      }
      store.markUsed(backing.path);
      patchJob(job.key, { stage: "queued", batchId: res.id });
      p.onQueued();
    } catch {
      patchJob(job.key, { stage: "error", error: t.upload.errCreate });
    }
  }

  async function uploadAndBuild(job: ChatJob, file: File) {
    if (!sourceContentType(file)) {
      patchJob(job.key, { stage: "error", error: t.upload.errNotSupported });
      return;
    }
    patchJob(job.key, { stage: "uploading", percent: 0, error: undefined });
    try {
      const saved = await store.upload(file, (percent) => patchJob(job.key, { percent }));
      await build(job, saved);
    } catch (e) {
      console.error("chat backing upload failed", e);
      patchJob(job.key, { stage: "error", error: F.uploadFailed });
    }
  }

  function pickFile(jobKey: string) {
    uploadFor.current = jobKey;
    fileInput.current?.click();
  }

  const allVideos: ChatVideo[] = batchIds.flatMap((id) => batches[id]?.videos ?? []);
  const selectedVideos = allVideos.filter((v) => selected.includes(v.id));
  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  function startPublish(mode: "now" | "schedule") {
    setNotice(null);
    if (!p.paid) {
      setLockedNote(true);
      p.onPaywall(true);
      return;
    }
    setPublishError(null);
    setPublishMode(mode);
  }

  async function confirmPublish(platforms: PublishNetwork[], accountIds?: string[]) {
    if (!publishMode) return;
    setPublishBusy(true);
    setPublishError(null);
    const groups = new Map<string, string[]>();
    for (const v of selectedVideos) groups.set(v.batchId, [...(groups.get(v.batchId) ?? []), v.id]);
    try {
      for (const [batchId, outputIds] of groups) {
        const res = await p.onPublish({
          batchId,
          outputIds,
          mode: publishMode,
          platforms,
          ...(accountIds?.length ? { accountIds } : {}),
        });
        if (!res.ok) {
          setPublishError(t.serverError(res.error));
          return;
        }
      }
      setNotice(publishMode === "now" ? F.publishDone : F.scheduleDone);
      setSelected([]);
      setPublishMode(null);
      void fetchBatches(batchIds);
    } finally {
      setPublishBusy(false);
    }
  }

  const pickChoices = store.backings.slice(0, PICK_MAX);

  const renderJob = ({ job, quietPay }: { job: ChatJob; quietPay?: boolean }) => {
        const b = job.batchId ? batches[job.batchId] : undefined;
        const status = job.batchId ? (b?.status ?? "queued") : null;
        const last = jobs[jobs.length - 1]?.key === job.key;
        return (
          <div ref={last ? lastJobRef : undefined} className="space-y-3" data-job-key={job.key} data-testid="chat-video-job" data-stage={status ?? job.stage}>
            <UserBubble editLabel="">{F.ask(job.hook)}</UserBubble>

            {!job.batchId && job.stage === "pick" && (
              <BotBubble>
                <p>{pickChoices.length ? F.pickBacking : F.needBacking}</p>
                {pickChoices.length > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-label={F.pickBacking}>
                    {pickChoices.map((bk) => (
                      <button
                        key={bk.path}
                        type="button"
                        aria-label={F.backingAria(bk.name)}
                        onClick={() => void build(job, bk)}
                        className="aspect-[9/16] cursor-pointer overflow-hidden rounded-xl border border-border bg-muted transition hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <BackingThumb backing={bk} className="size-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-10 rounded-full bg-foreground px-4 text-background hover:bg-foreground/90"
                    onClick={() => pickFile(job.key)}
                  >
                    <Upload aria-hidden="true" />
                    {pickChoices.length ? F.uploadOther : F.upload}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-10 rounded-full px-4"
                    onClick={() => setJobs((list) => list.filter((j) => j.key !== job.key))}
                  >
                    <X aria-hidden="true" />
                    {F.cancel}
                  </Button>
                </div>
              </BotBubble>
            )}

            {!job.batchId && job.stage === "uploading" && (
              <BotBubble>
                <p role="status">{F.uploading(job.percent ?? 0)}</p>
                <div className="mt-2 h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: `${Math.max(4, job.percent ?? 0)}%` }} />
                </div>
              </BotBubble>
            )}

            {!job.batchId && job.stage === "queueing" && (
              <BotBubble>
                <p role="status" className="flex items-center gap-2">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> {F.queueing}
                </p>
              </BotBubble>
            )}

            {!job.batchId && job.stage === "error" && (
              <BotBubble>
                <p role="alert" className="text-destructive">{job.error ?? F.failed}</p>
                <Button type="button" size="sm" variant="outline" className="mt-3 h-10 rounded-full px-4" onClick={() => patchJob(job.key, { stage: "pick", error: undefined })}>
                  <RotateCcw aria-hidden="true" />
                  {F.retry}
                </Button>
              </BotBubble>
            )}

            {/* Только текст: кнопка оплаты одна - закреплена над полем ввода. */}
            {!job.batchId && job.stage === "payment" && !quietPay && (
              <BotBubble>
                <p data-testid="chat-payment-text">{F.payment}</p>
              </BotBubble>
            )}

            {status === "queued" && (
              <BotBubble>
                <p role="status" className="flex items-center gap-2">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> {F.queued}
                </p>
              </BotBubble>
            )}
            {status === "processing" && (
              <BotBubble>
                <p role="status" className="flex items-center gap-2">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> {F.processing}
                </p>
              </BotBubble>
            )}
            {status === "failed" && (
              <BotBubble>
                <p role="alert">{F.failed}</p>
                <Button type="button" size="sm" variant="outline" className="mt-3 h-10 rounded-full px-4" onClick={() => patchJob(job.key, { batchId: undefined, stage: "pick" })}>
                  <RotateCcw aria-hidden="true" />
                  {F.retry}
                </Button>
              </BotBubble>
            )}
            {status === "missing" && (
              <BotBubble>
                <p className="text-muted-foreground">{F.missing}</p>
              </BotBubble>
            )}
            {status === "ready" && b && (
              <div data-testid="chat-ready">
                <BotBubble className="max-w-full">
                  <p>{F.ready}</p>
                    <div className="mt-3 flex flex-wrap gap-3">
                    {b.videos.map((v) => (
                      <ChatVideoCard key={v.id} video={v} selected={selected.includes(v.id)} onToggle={() => toggle(v.id)} />
                    ))}
                  </div>
                </BotBubble>
              </div>
            )}
          </div>
        );
  };

  // Компонент должен быть один и тот же между отрисовками: иначе React на каждое обновление чата
  // размонтирует ролики, они грузятся заново, а окно просмотра закрывается (серая заглушка вместо видео).
  const renderJobRef = useRef(renderJob);
  renderJobRef.current = renderJob;
  const JobBlock = useMemo(
    () =>
      function JobBlock(props: { job: ChatJob; quietPay?: boolean }) {
        return renderJobRef.current(props);
      },
    [],
  );

  const afterJobs = (
    <>
      {p.notice}
      {selectedVideos.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-3.5" data-testid="chat-selection">
          <p className="text-[15px] font-semibold">{F.selectedCount(selectedVideos.length)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" className="h-10 rounded-full bg-foreground px-4 text-background hover:bg-foreground/90" onClick={() => startPublish("now")}>
              <Send aria-hidden="true" />
              {F.publishNow}
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-10 rounded-full px-4" onClick={() => startPublish("schedule")}>
              <CalendarPlus aria-hidden="true" />
              {F.schedule}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-10 rounded-full px-3 text-muted-foreground" onClick={() => setSelected([])}>
              {F.clear}
            </Button>
          </div>
          {lockedNote && !p.paid && <p className="mt-3 text-[14px] text-muted-foreground">{F.publishLocked}</p>}
        </div>
      )}
      {notice && (
        <BotBubble>
          <p role="status">{notice}</p>
        </BotBubble>
      )}

      {!p.hidePaywall && (
        <ChatSubscriptionBlock
          open={p.paywall}
          paid={p.paid}
          renewing={Boolean(p.renewing)}
          email={p.email}
          total={p.total}
          subscriptionExpiresAt={p.subscriptionExpiresAt ?? null}
          onRenew={p.onRenew}
          onClose={() => p.onPaywall(false)}
        />
      )}

    </>
  );

  const list = jobs.map((job) => <JobBlock key={job.key} job={job} />);

  return (
    <ChatVideoTimelineCtx.Provider value={{ jobs, JobBlock, afterJobs, paid: p.paid, readyCount, readyReels: Math.max(p.readyReels ?? 0, allVideos.length), openPaywall: () => p.onPaywall(true) }}>
      <div
        className={p.wrap ? "flex h-full min-h-0 flex-col overflow-hidden" : "space-y-4"}
        data-testid="chat-video-flow"
      >
        <input
          ref={fileInput}
          type="file"
          accept={SOURCE_ACCEPT}
          className="hidden"
          data-testid="chat-backing-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            const job = jobs.find((j) => j.key === uploadFor.current);
            uploadFor.current = null;
            if (file && job) void uploadAndBuild(job, file);
          }}
        />
        {p.wrap ? <div data-testid="chat-video-wrap" className="flex min-h-0 flex-1 flex-col overflow-hidden">{p.wrap}</div> : (
          <>
            {list}
            {afterJobs}
          </>
        )}
        {publishMode && (
          <PublishTargetsDialog
            open
            onOpenChange={(open) => {
              if (!open && !publishBusy) setPublishMode(null);
            }}
            connected={p.connected}
            mode={publishMode}
            busy={publishBusy}
            error={publishError}
            title={publishMode === "now" ? F.publishTitle : F.scheduleTitle}
            confirmLabel={publishMode === "now" ? F.publishNow : F.schedule}
            onConfirm={(platforms, _music, _reels, accountIds) => void confirmPublish(platforms, accountIds)}
            {...(p.onOpenProfile ? { onOpenProfile: p.onOpenProfile } : {})}
          />
        )}
      </div>
    </ChatVideoTimelineCtx.Provider>
  );
}

ChatVideoFlow.wrapsTimeline = true;

export function ChatVideoCard({ video, selected, onToggle }: { video: ChatVideo; selected: boolean; onToggle: () => void }) {
  const t = useT();
  const F = t.chatFlow;
  const [watching, setWatching] = useState(false);
  const published = video.publishStatus === "published";
  const scheduled = Boolean(video.scheduledFor) && !published;
  return (
    <figure
      className={cn(
        "w-[min(46vw,200px)] overflow-hidden rounded-2xl border bg-card transition-colors",
        selected ? "border-foreground ring-1 ring-foreground" : "border-border",
      )}
      aria-label={F.videoAria(video.hook)}
      data-testid="chat-video-card"
    >
      <button
        type="button"
        aria-label={`${t.calendar.watch}: ${video.hook}`}
        onClick={() => setWatching(true)}
        className="relative block aspect-[9/16] w-full cursor-pointer overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="chat-video-watch"
      >
        <ReelPosterPreview
          outputId={video.id}
          src={video.url}
          posterUrl={video.posterUrl}
          controls={false}
          className="pointer-events-none"
          fallbackTitle={video.hook}
        />
        <span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/15">
          <span className="flex size-11 items-center justify-center rounded-full bg-black/70 text-white">
            <Play className="size-5 fill-current" aria-hidden="true" />
          </span>
        </span>
      </button>
      <Dialog open={watching} onOpenChange={setWatching}>
        <DialogContent className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
          <div className="aspect-[9/16] max-h-[70vh] w-full overflow-hidden rounded-md bg-black">
            {watching && <ReelPosterPreview outputId={video.id} src={video.url} posterUrl={video.posterUrl} autoPlay />}
          </div>
          {video.hook ? <p className="text-[13px] font-semibold leading-snug">{video.hook}</p> : null}
          <SaveVideoLink
            url={video.downloadUrl}
            name={readableReelName(video.hook)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[13px] font-semibold transition-colors hover:border-foreground"
          >
            <Download className="size-4" aria-hidden="true" /> {F.download}
          </SaveVideoLink>
        </DialogContent>
      </Dialog>
      <figcaption className="space-y-2 p-2.5">
        <p className="line-clamp-2 text-[13px] font-medium leading-snug">{video.hook}</p>
        {(published || scheduled) && (
          <p className="text-[12px] text-muted-foreground">{published ? F.publishedNote : F.scheduledNote}</p>
        )}
        <button
          type="button"
          aria-pressed={selected}
          onClick={onToggle}
          className={cn(
            "inline-flex h-9 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors",
            selected ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground",
          )}
        >
          {selected && <Check className="size-3.5" aria-hidden="true" />}
          {selected ? F.selected : F.select}
        </button>
        <SaveVideoLink
          url={video.downloadUrl}
          name={readableReelName(video.hook)}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border text-[13px] font-semibold text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
        >
          <Download className="size-4" aria-hidden="true" /> {F.download}
        </SaveVideoLink>
      </figcaption>
    </figure>
  );
}

export function ChatSubscriptionBlock({
  open,
  paid,
  renewing,
  email,
  total,
  subscriptionExpiresAt,
  onRenew,
  onClose,
}: {
  open: boolean;
  paid: boolean;
  renewing?: boolean | undefined;
  email: string | null;
  total: number;
  subscriptionExpiresAt?: string | null | undefined;
  onRenew?: (() => void) | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const F = t.chatFlow;
  if (!open) return null;
  return (
    <div className="scroll-mt-4 space-y-3" data-testid="chat-subscription">
      <UserBubble editLabel="">{F.subscribeAsk}</UserBubble>
      {paid && !renewing ? (
        <BotBubble>
          <p>{F.activeLead}</p>
          {subscriptionExpiresAt && (
            <SubscriptionUntil expiresAt={subscriptionExpiresAt} onRenew={onRenew} className="mt-3" />
          )}
        </BotBubble>
      ) : (
        <>
          <BotBubble>{F.subscribeLead}</BotBubble>
          <PaywallCard compact email={email} total={total} />
        </>
      )}
      <Button type="button" size="sm" variant="ghost" className="h-9 rounded-full px-3 text-muted-foreground" onClick={onClose}>
        {F.close}
      </Button>
    </div>
  );
}
