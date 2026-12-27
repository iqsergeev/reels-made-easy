import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Download, Image as ImageIcon, LoaderCircle, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  CAPTION_MAX,
  calendarEditBlock,
  captionNeedsExpand,
  isCalendarReelEditable,
  syncCaptionWord,
  type CalendarEditBlock,
} from "@/lib/calendar-caption";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { useKeywordBotCovers } from "./keyword-bots/words-context";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, optionalReward, stripLeadingHook } from "@/lib/hook-text";
import { type ConnectedNetworks, type PublishNetwork } from "@/lib/publish-targets";
import { publishButtonState, publishErrorMessage, type PlatformPublication, type PublishErrorCode } from "@/lib/publish-status";

const EMPTY_PUBLICATIONS: PlatformPublication[] = [];

export function errorLabels(t: {
  calendar: {
    publishErrorKey: string;
    publishErrorQuota: string;
    publishErrorNetwork: string;
    publishErrorMusicLogin: string;
    publishErrorMusicTrack: string;
    publishErrorTrialFollowers: string;
    publishErrorTrialLimit: string;
    publishError: string;
  };
}): Record<PublishErrorCode, string> {
  return {
    key: t.calendar.publishErrorKey,
    quota: t.calendar.publishErrorQuota,
    network: t.calendar.publishErrorNetwork,
    music_login: t.calendar.publishErrorMusicLogin,
    music_track: t.calendar.publishErrorMusicTrack,
    trial_followers: t.calendar.publishErrorTrialFollowers,
    trial_limit: t.calendar.publishErrorTrialLimit,
    generic: t.calendar.publishError,
  };
}

import { formatSlotTime } from "@/lib/calendar-slots";
import { publishedStamp } from "@/lib/ready-archive";
import type { ProfileTarget } from "@/lib/profile-sections";
import { PublishTargetsDialog } from "./PublishTargetsDialog";
import { AddonPostPrompt } from "./AddonPostPrompt";
import { usePublishAccess } from "./publish-access-context";
import { lockedNetworks, withoutLocked } from "@/lib/account-addons";
import { useReelsModeDefault } from "./reels-mode-context";
import { useResolvedVideoOptions } from "./VideoOptionsPicker";
import { keepsOriginalSound } from "@/lib/video-mode";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { calendarDeleteBlock } from "@/lib/calendar-reel-delete";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { SaveVideoLink } from "./SaveVideoLink";
import { mediaPathKey, readableReelName } from "@/lib/saved-video";
import { PlatformIcon, type HandleAccount } from "./AccountHandle";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { ReelCoverDialog, type CoverActionResult, type CoverRemoveResult } from "./ReelCoverDialog";

export type CalendarCaptionSaveResult =
  | {
      ok: true;
      caption: string;
      codeWord: string;
      reward?: string;
      captionSaved?: boolean;
      rewardSaved?: boolean;
      error?: "notReady";
    }
  | { ok: false; error: CalendarEditBlock | "save" | "notReady" };

export type CalendarDeleteResult = { ok: true } | { ok: false; error: "scheduled" | "notFound" | "delete" };

export type CalendarReelCardProps = {
  item: CabinetCalendarItem;
  nowMs: number;
  /** Кнопка времени (слоты дня) - отдельное действие, клик не открывает редактор. */
  timeControl?: ReactNode;
  /** false - колонки caption ещё нет (до миграции 0017). */
  captionPersistable?: boolean;
  /** false - колонки code_word_reward ещё нет (до миграции 0018). */
  rewardPersistable?: boolean;
  tone?: "ty" | "vy";
  onSave: (p: { id: string; caption: string; codeWord: string; reward: string }) => Promise<CalendarCaptionSaveResult>;
  onSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  /** Удалить ролик (строка и файл). Без него кнопки «Удалить» нет. */
  onDelete?: (id: string) => Promise<CalendarDeleteResult>;
  /** Подключённые сети для диалога «Опубликовать». */
  connected?: ConnectedNetworks;
  /** Публикация выбранных сетей через Zernio. Без неё кнопки «Опубликовать» нет. */
  onPublish?: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    /** Конкретные аккаунты (несколько аккаунтов одной сети). */
    accountIds?: string[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onOpenProfile?: (section: ProfileTarget) => void;
  /** Музыка из каталога Instagram в окне «Опубликовать». */
  music?: InstagramMusicApi;
  /** tile - превью 9:16 в сетке «Студии»; нажатие открывает плеер и действия. */
  layout?: "row" | "tile";
  /** Без миниатюры слева: плеер уже есть рядом (панель ролика в «Моём контенте»). */
  hideThumb?: boolean;
  /** Сразу открыть редактор описания (панель ролика в «Моём контенте»). */
  defaultOpen?: boolean;
  /** Строка под описанием (в «Медиаплане» - режим выхода и музыка ролика). */
  footer?: ReactNode;
  /** Уведомление родителю при изменении/удалении пользовательской обложки поста. */
  onCoverChanged?: (id: string, coverUrl: string) => void;
  /** Переопределения серверных действий обложки для тестов и предпросмотра. */
  coverUploadFn?: (input: { outputId: string; dataUrl: string }) => Promise<CoverActionResult>;
  coverGenerateFn?: (input: { outputId: string; prompt: string }) => Promise<CoverActionResult>;
  coverRemoveFn?: (input: { outputId: string }) => Promise<CoverRemoveResult>;
};

export function CalendarReelCard({
  item,
  nowMs,
  timeControl,
  captionPersistable = true,
  rewardPersistable = true,
  tone = "ty",
  onSave,
  onSaved,
  onDelete,
  connected,
  onPublish,
  onOpenProfile,
  music,
  layout = "row",
  hideThumb = false,
  defaultOpen = false,
  footer,
  onCoverChanged,
  coverUploadFn,
  coverGenerateFn,
  coverRemoveFn,
}: CalendarReelCardProps) {
  const t = useT();
  const past = Date.parse(item.scheduledFor) <= nowMs;
  const published = item.publishStatus === "published";
  const scheduled = item.publishStatus === "scheduled";
  const block = calendarEditBlock(item, nowMs);
  const editable = isCalendarReelEditable(item, nowMs);
  const canEditCaption = editable && captionPersistable;
  const canEditWord = editable;
  const canEditReward = editable && rewardPersistable;

  const [open, setOpen] = useState(defaultOpen);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(() => stripLeadingHook(item.caption, item.hook));
  const [wordDraft, setWordDraft] = useState(item.codeWord);
  const [coverDialogOpen, setCoverDialogOpen] = useState(false);
  const [localCoverUrl, setLocalCoverUrl] = useState(item.coverUrl ?? "");
  useEffect(() => {
    setLocalCoverUrl(item.coverUrl ?? "");
  }, [item.coverUrl]);
  const effectiveCoverUrl = localCoverUrl.trim();
  const botCovers = useKeywordBotCovers(item.codeWord);
  const [rewardDraft, setRewardDraft] = useState(item.reward ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const clampRef = useRef<HTMLDivElement>(null);
  const [watching, setWatching] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [musicNeedFacebook, setMusicNeedFacebook] = useState(false);
  const accountReelsDefault = useReelsModeDefault();
  const ownVideo = useResolvedVideoOptions(item.videoOptions);
  // Режим выхода: свой выбор ролика («Цех»), иначе значение аккаунта.
  const reelsDefault = accountReelsDefault
    ? item.videoOptions?.mode
      ? { mode: ownVideo.mode, graduation: ownVideo.graduation }
      : accountReelsDefault
    : undefined;
  const deleteBlocked = calendarDeleteBlock(item.publishStatus);
  const networks = connected ?? { instagram: null, tiktok: null };
  const visibleCaption = stripLeadingHook(item.caption, item.hook);
  const publications = item.publications ?? EMPTY_PUBLICATIONS;
  // Доплата за аккаунт (0039): в аккаунты без неё «Опубликовать» нет, только выложить самому.
  const publishAccess = usePublishAccess();
  const locked = lockedNetworks(networks, publishAccess);
  const publishNetworks = withoutLocked(networks, locked) as ConnectedNetworks;
  const buttonState = publishButtonState(publishNetworks, publications);
  const addonPrompt = locked.length > 0 && buttonState === "hidden" && !published && !scheduled;
  // Загруженный MP4 сразу встаёт в очередь сети на свой слот, поэтому кнопки не было.
  // Для него «Опубликовать» выкладывает ролик сейчас: поставленный пост снимается перед публикацией.
  const queuedPublications = publications.filter((p) => p.status === "scheduled");
  const publishQueuedUpload = Boolean(
    item.readyUpload &&
    buttonState === "scheduled" &&
    !published &&
    !publications.some((p) => p.status === "publishing") &&
    queuedPublications.length > 0 &&
    queuedPublications.every((p) => !p.scheduledFor || Date.parse(p.scheduledFor) > nowMs),
  );
  const canPublish = Boolean(
    onPublish && item.batchId && (buttonState === "publish" || publishQueuedUpload),
  );
  const originalSound = keepsOriginalSound(Boolean(item.readyUpload), item.videoOptions);

  async function removeReel() {
    if (!onDelete) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await onDelete(item.id);
      if (!res.ok) {
        setDeleteError(res.error === "scheduled" ? t.calendar.deleteLockedScheduled : t.calendar.deleteError);
        setConfirmDelete(false);
      }
    } catch {
      setDeleteError(t.calendar.deleteError);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    setCaptionDraft(stripLeadingHook(item.caption, item.hook));
    setWordDraft(item.codeWord);
    setRewardDraft(item.reward ?? "");
  }, [item.caption, item.codeWord, item.reward, item.hook]);

  useLayoutEffect(() => {
    setExpanded(false);
    const el = clampRef.current;
    setOverflow(Boolean(el && el.scrollHeight > el.clientHeight + 1) || captionNeedsExpand(visibleCaption));
  }, [visibleCaption]);

  const lockedText =
    block === "published"
      ? t.calendar.captionLockedPublished
      : block === "scheduled"
        ? t.calendar.captionLockedScheduled
        : block === "past"
          ? t.calendar.captionLockedPast
          : null;

  function stop(e: MouseEvent) {
    e.stopPropagation();
  }

  async function sendPublish(
    platforms: PublishNetwork[],
    track?: MusicChoice,
    reels?: InstagramReelsSetting,
    accountIds?: string[],
  ) {
    if (!onPublish || !item.batchId) return;
    if (!platforms.length) {
      setPublishError(t.calendar.publishEmpty);
      return;
    }
    setPublishBusy(true);
    setPublishError(null);
    try {
      const res = await onPublish({
        id: item.id,
        batchId: item.batchId,
        platforms,
        ...(accountIds !== undefined ? { accountIds } : {}),
        mode: "now",
        ...(track && !originalSound ? { music: track } : {}),
        ...(reels ? { reels } : {}),
      });
      if (!res.ok) {
        setMusicNeedFacebook(res.error === "music_login");
        setPublishError(publishErrorMessage(res.error, errorLabels(t)));
      } else setPublishing(false);
    } catch {
      setPublishError(t.calendar.publishError);
    } finally {
      setPublishBusy(false);
    }
  }

  function onWordChange(value: string) {
    const next = value.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, CODE_WORD_MAX);
    setCaptionDraft((c) =>
      syncCaptionWord(c, item.hook, wordDraft, next, item.lang, tone, rewardDraft, rewardDraft),
    );
    setWordDraft(next);
    setNotice(null);
  }

  function onRewardChange(value: string) {
    const next = value.slice(0, CODE_WORD_REWARD_MAX);
    setCaptionDraft((c) =>
      syncCaptionWord(c, item.hook, wordDraft, wordDraft, item.lang, tone, rewardDraft, next),
    );
    setRewardDraft(next);
    setNotice(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!editable) return;
    if (!canEditCaption && !canEditWord) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await onSave({
        id: item.id,
        caption: canEditCaption ? captionDraft : item.caption,
        codeWord: wordDraft,
        reward: canEditReward ? optionalReward(rewardDraft) : (item.reward ?? ""),
      });
      if (!res.ok) {
        const text =
          res.error === "published"
            ? t.calendar.captionLockedPublished
            : res.error === "scheduled"
              ? t.calendar.captionLockedScheduled
              : res.error === "past"
                ? t.calendar.captionLockedPast
                : res.error === "notReady"
                  ? t.calendar.captionNotReady
                  : t.calendar.captionError;
        setNotice({ kind: "error", text });
        return;
      }
      setCaptionDraft(res.caption);
      setWordDraft(res.codeWord);
      setRewardDraft(res.reward ?? rewardDraft);
      onSaved?.({
        id: item.id,
        caption: res.caption,
        codeWord: res.codeWord,
        reward: res.reward ?? optionalReward(rewardDraft),
      });
      if (res.error === "notReady") {
        setNotice({ kind: "error", text: t.calendar.captionNotReady });
        return;
      }
      if (res.rewardSaved === false && optionalReward(rewardDraft)) {
        setNotice({ kind: "error", text: t.codeWords.rewardNotReady });
        return;
      }
      setNotice({ kind: "ok", text: t.calendar.captionSaved });
      setOpen(false);
    } catch {
      setNotice({ kind: "error", text: t.calendar.captionError });
    } finally {
      setBusy(false);
    }
  }

  const showToggle = overflow || expanded;

  if (layout === "tile") {
    return (
      <div>
        <button
          type="button"
          aria-label={item.hook ? `${t.calendar.watch}: ${item.hook}` : t.calendar.watch}
          disabled={!item.url}
          onClick={() => item.url && setWatching(true)}
          className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
        >
          {item.url ? (
            <ReelPosterPreview key={mediaPathKey(item.url)} outputId={item.id} src={item.url} posterUrl={item.posterUrl} controls={false}  fallbackTitle={item.hook} />
          ) : null}
          {item.url ? (
            <span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/20">
              <span className="flex size-10 items-center justify-center rounded-full bg-black/70 text-white">
                <Play className="size-5 fill-current" aria-hidden="true" />
              </span>
            </span>
          ) : null}
          {item.style === "scenario" ? (
            <span
              className="pointer-events-none absolute left-2 top-2 inline-flex rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium leading-none text-white backdrop-blur-sm"
            >
              {t.calendar.typeScenario}
            </span>
          ) : null}
        </button>
        {item.url && (
          <Dialog open={watching} onOpenChange={setWatching}>
            <DialogContent
              className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10"
              aria-describedby={undefined}
            >
              <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
              <div className="aspect-[9/16] max-h-[70vh] w-full overflow-hidden rounded-md bg-black">
                {watching && <ReelPosterPreview outputId={item.id} src={item.url} posterUrl={item.posterUrl}  fallbackTitle={item.hook} />}
              </div>
              {item.hook ? <p className="text-[13px] font-semibold leading-snug">{item.hook}</p> : null}
              <div className="flex flex-wrap items-center gap-1.5">
                {canPublish && (
                  <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12px]" onClick={() => setPublishing(true)}>
                    {t.calendar.publish}
                  </Button>
                )}
                {!canPublish && onPublish && item.batchId && buttonState === "published" && !publications.length && (
                  <PublishStateBadge label={t.calendar.statusChipPublished} />
                )}
                {!canPublish && onPublish && item.batchId && buttonState === "scheduled" && !publications.length && (
                  <PublishStateBadge label={t.calendar.publishQueued} />
                )}
                {(item.downloadUrl || item.url) && (
                  <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-[12px]">
                    <SaveVideoLink url={item.downloadUrl || item.url} name={readableReelName(item.hook)}>
                      <Download aria-hidden="true" /> {t.calendar.download}
                    </SaveVideoLink>
                  </Button>
                )}
                {onDelete && !deleteBlocked && !confirmDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2.5 text-[12px] text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      setConfirmDelete(true);
                      setDeleteError("");
                    }}
                  >
                    <Trash2 aria-hidden="true" /> {t.calendar.delete}
                  </Button>
                )}
              </div>
              {addonPrompt && locked[0] && (
                <AddonPostPrompt caption={visibleCaption} due={past} network={locked[0]} />
              )}
              {confirmDelete && (
                <div className="rounded-md border border-border bg-muted/40 p-2" role="group">
                  <p className="text-[12px] leading-snug text-foreground">{t.calendar.deleteConfirm}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button type="button" variant="destructive" size="sm" className="h-8 px-2.5 text-[12px]" disabled={deleting} onClick={() => void removeReel()}>
                      {deleting && <LoaderCircle className="size-4 animate-spin" />}
                      {t.calendar.deleteYes}
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12px]" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                      {t.calendar.deleteNo}
                    </Button>
                  </div>
                </div>
              )}
              {deleteError && <p role="alert" className="text-[12px] text-destructive">{deleteError}</p>}
            </DialogContent>
          </Dialog>
        )}
        {canPublish && (
          <PublishTargetsDialog
            open={publishing}
            onOpenChange={(open) => {
              setPublishing(open);
              if (!open) {
                setPublishError(null);
                setMusicNeedFacebook(false);
              }
            }}
            connected={networks}
            locked={locked}
            publications={publications}
            mode="now"
            busy={publishBusy}
            error={publishError}
            onConfirm={(platforms, track, reels, accountIds) => void sendPublish(platforms, track, reels, accountIds)}
            {...(reelsDefault ? { reelsDefault } : {})}
            {...(music && !originalSound ? { music, musicNeedFacebook } : {})}
            {...(publishQueuedUpload ? { allowScheduled: true } : {})}
            {...(onOpenProfile ? { onOpenProfile: () => onOpenProfile("instagram") } : {})}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex w-full min-w-0 max-w-full cursor-pointer gap-3.5 overflow-hidden rounded-2xl border border-border bg-card p-3.5 transition-colors hover:border-foreground/20 sm:gap-4 sm:p-4",
      )}
      aria-expanded={open}
      onClick={() => {
        setOpen((v) => !v);
        setNotice(null);
      }}
    >
      {!hideThumb && (
      <div className="flex w-[96px] shrink-0 flex-col items-center gap-1.5 sm:w-[112px]" onClick={stop}>
        <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-black">
          {effectiveCoverUrl ? (
            <>
              <img
                src={resolveBrowserStorageUrl(effectiveCoverUrl)}
                alt={t.calendar.coverBadge}
                className="size-full object-contain"
                data-testid="calendar-cover-image"
              />
              <span
                className="pointer-events-none absolute left-1.5 top-1.5 z-[3] inline-flex items-center rounded-full border border-white/15 bg-black/80 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white"
                data-testid="calendar-cover-badge"
              >
                {t.calendar.coverBadge}
              </span>
            </>
          ) : item.url ? (
            <ReelPosterPreview
              key={mediaPathKey(item.url)}
              outputId={item.id}
              src={item.url}
              posterUrl={item.posterUrl}
              controls={false}
              fit="contain"
              fallbackTitle={item.hook}
              className="size-full"
            />
          ) : (
            <div className="flex size-full items-center justify-center px-2 text-center text-[10px] font-medium leading-tight text-muted-foreground">
              9:16
            </div>
          )}
          {item.url ? (
            <button
              type="button"
              aria-label={t.calendar.watch}
              className="absolute inset-0 z-[2] flex items-center justify-center bg-black/20 transition-colors hover:bg-black/35"
              onClick={() => setWatching(true)}
            >
              <span className="flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/75 text-white">
                <Play className="size-4 fill-current" aria-hidden="true" />
              </span>
            </button>
          ) : null}
        </div>
        <span className="w-full truncate text-center text-[11px] font-medium text-muted-foreground">
          {effectiveCoverUrl ? t.calendar.coverBadge : t.calendar.previewCaption}
        </span>
      </div>
      )}
      <div className="flex min-w-0 max-w-full flex-1 flex-col overflow-hidden">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div
            className="text-[15px] font-bold tracking-tight text-foreground"
            onClick={stop}
          >
            {timeControl}
          </div>
          <span
            className="inline-flex shrink-0 items-center rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium leading-none text-foreground"
          >
            {item.kind === "reach"
              ? t.calendar.typeReach
              : item.kind === "expert"
                ? t.calendar.typeExpert
                : item.kind === "cuts"
                  ? t.calendar.typeCuts
                  : item.style === "scenario"
                  ? t.calendar.typeScenario
                  : t.calendar.typeRegular}
          </span>
        </div>
        {!open && (
          <>
            {visibleCaption ? (
              <div className="mt-1.5">
                <div className="text-[11px] font-semibold text-muted-foreground">{t.calendar.captionLabel}</div>
                <div
                  ref={clampRef}
                  className={cn(
                    "mt-0.5 whitespace-pre-line break-words text-[12px] leading-snug text-muted-foreground [overflow-wrap:anywhere]",
                    !expanded && "line-clamp-3",
                  )}
                >
                  {visibleCaption}
                </div>
                {showToggle && (
                  <button
                    type="button"
                    className="mt-0.5 text-[12px] font-semibold text-foreground underline underline-offset-2 hover:text-brand"
                    onClick={(e) => {
                      stop(e);
                      setExpanded((v) => !v);
                    }}
                  >
                    {expanded ? t.calendar.captionShowLess : t.calendar.captionShowMore}
                  </button>
                )}
              </div>
            ) : null}
            {item.style !== "scenario" && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={
                  item.codeWord
                    ? "inline-flex w-fit rounded-full border border-border bg-muted/70 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-foreground"
                    : "inline-flex w-fit rounded-full border border-dashed border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                }
              >
                {item.codeWord || t.calendar.codeWordNone}
              </span>
              {botCovers ? (
                <span
                  className="inline-flex w-fit items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-semibold text-foreground"
                  title={t.keywordBots.botBadgeTitle}
                  data-testid="calendar-bot-badge"
                >
                  {t.keywordBots.botBadge}
                </span>
              ) : null}
              {item.codeWord && item.reward ? (
                <span className="inline-flex w-fit rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {item.reward}
                </span>
              ) : null}
            </div>
            )}
          </>
        )}

        {open && (
          <form className="mt-2 flex flex-col gap-2" onClick={stop} onSubmit={(e) => void submit(e)}>
            <label className="block">
              <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.captionLabel}</span>
              <Textarea
                value={captionDraft}
                maxLength={CAPTION_MAX}
                rows={4}
                disabled={!canEditCaption || busy}
                aria-label={t.calendar.captionLabel}
                onChange={(e) => {
                  setCaptionDraft(e.target.value.slice(0, CAPTION_MAX));
                  setNotice(null);
                }}
                className="mt-1 min-h-[96px] text-[13px]"
              />
            </label>
            {/* У сценарных роликов кодового слова нет. */}
            {item.style !== "scenario" && (
            <label className="block">
              <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.codeWordLabel}</span>
              <Input
                value={wordDraft}
                maxLength={CODE_WORD_MAX}
                disabled={!canEditWord || busy}
                aria-label={t.calendar.codeWordLabel}
                onChange={(e) => onWordChange(e.target.value)}
                className="mt-1 h-10 uppercase"
              />
            </label>
            )}
            {wordDraft && item.style !== "scenario" ? (
              <label className="block">
                <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.rewardLabel}</span>
                <Input
                  value={rewardDraft}
                  maxLength={CODE_WORD_REWARD_MAX}
                  placeholder={t.codeWords.rewardPlaceholder}
                  disabled={!canEditReward || busy}
                  aria-label={t.calendar.rewardLabel}
                  onChange={(e) => onRewardChange(e.target.value)}
                  className="mt-1 h-10"
                />
              </label>
            ) : null}
            {lockedText && !editable && (
              <p className="text-[12px] text-muted-foreground">{lockedText}</p>
            )}
            {editable && !captionPersistable && (
              <p className="text-[12px] text-muted-foreground">{t.calendar.captionNotReady}</p>
            )}
            {editable && wordDraft && !rewardPersistable && (
              <p className="text-[12px] text-muted-foreground">{t.codeWords.rewardNotReady}</p>
            )}
            {notice && (
              <p role="alert" className={cn("text-[12px]", notice.kind === "ok" ? "text-brand" : "text-destructive")}>
                {notice.text}
              </p>
            )}
            {editable && (
              <Button type="submit" size="sm" className="self-start" disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    {t.calendar.captionSaving}
                  </>
                ) : (
                  t.calendar.captionSave
                )}
              </Button>
            )}
          </form>
        )}

        <PlatformPublishStatusList
          publications={publications}
          locale={t.locale}
          heading={t.calendar.publishDestinations}
          labels={{
            instagram: t.calendar.networkInstagram,
            tiktok: t.calendar.networkTiktok,
            facebook: t.calendar.networkFacebook,
            published: t.calendar.statusChipPublished,
            scheduled: t.calendar.publishQueued,
            publishing: t.calendar.statusPublishing,
            failed: t.calendar.statusFailed,
            retry: t.calendar.statusRetry,
            openPost: t.calendar.statusOpenPost,
            errors: errorLabels(t),
          }}
          canRetry={Boolean(onPublish && item.batchId)}
          retryBusy={publishBusy}
          onRetry={(platform, accountId) =>
            void sendPublish([platform], undefined, undefined, accountId ? [accountId] : undefined)
          }
        />
        {!publications.length && (published || scheduled) && (
          <div className="mt-1.5">
            <PublishStateBadge
              label={
                published
                  ? publishedStamp(item)
                    ? `${t.calendar.statusChipPublished} · ${formatSlotTime(publishedStamp(item)!, t.locale)}`
                    : t.calendar.statusChipPublished
                  : t.calendar.publishQueued
              }
            />
          </div>
        )}

        {/* Обложка, публикация, скачивание и удаление ролика - здесь, в карточке слота. */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5" onClick={stop}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-lg border-border bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
            onClick={() => setCoverDialogOpen(true)}
            data-testid="calendar-cover-button"
          >
            <ImageIcon className="size-3.5" aria-hidden="true" />
            {t.calendar.coverButton}
          </Button>
          {canPublish && (
            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12px]" onClick={() => setPublishing(true)}>
              {t.calendar.publish}
            </Button>
          )}
          {!canPublish && onPublish && item.batchId && buttonState === "published" && !publications.length && (
            <PublishStateBadge label={t.calendar.statusChipPublished} />
          )}
          {!canPublish && onPublish && item.batchId && buttonState === "scheduled" && !publications.length && (
            <PublishStateBadge label={t.calendar.publishQueued} />
          )}
          {(item.downloadUrl || item.url) && (
            <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-[12px]">
              <SaveVideoLink url={item.downloadUrl || item.url} name={readableReelName(item.hook)}>
                <Download aria-hidden="true" /> {t.calendar.download}
              </SaveVideoLink>
            </Button>
          )}
          {onDelete && !deleteBlocked && !confirmDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-[12px] text-muted-foreground hover:text-destructive"
              onClick={() => {
                setConfirmDelete(true);
                setDeleteError("");
              }}
            >
              <Trash2 aria-hidden="true" /> {t.calendar.delete}
            </Button>
          )}
        </div>
        {addonPrompt && locked[0] && (
          <AddonPostPrompt className="mt-2" caption={visibleCaption} due={past} network={locked[0]} />
        )}
        {confirmDelete && (
          <div className="mt-2 rounded-md border border-border bg-muted/40 p-2" onClick={stop} role="group">
            <p className="text-[12px] leading-snug text-foreground">{t.calendar.deleteConfirm}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-8 px-2.5 text-[12px]"
                disabled={deleting}
                onClick={() => void removeReel()}
              >
                {deleting && <LoaderCircle className="size-4 animate-spin" />}
                {t.calendar.deleteYes}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-[12px]"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
              >
                {t.calendar.deleteNo}
              </Button>
            </div>
          </div>
        )}
        {deleteError && (
          <p role="alert" className="mt-1.5 text-[12px] text-destructive" onClick={stop}>
            {deleteError}
          </p>
        )}
        {footer ? (
          <div className="mt-2.5 min-w-0 border-t border-border/70 pt-2" onClick={stop}>
            {footer}
          </div>
        ) : null}
      </div>

      <div className="contents" onClick={stop}>
        <ReelCoverDialog
          open={coverDialogOpen}
          onOpenChange={setCoverDialogOpen}
          outputId={item.id}
          caption={visibleCaption}
          hook={item.hook}
          coverUrl={effectiveCoverUrl}
          onChanged={(nextUrl) => {
            setLocalCoverUrl(nextUrl);
            onCoverChanged?.(item.id, nextUrl);
          }}
          {...(coverUploadFn ? { uploadFn: coverUploadFn } : {})}
          {...(coverGenerateFn ? { generateFn: coverGenerateFn } : {})}
          {...(coverRemoveFn ? { removeFn: coverRemoveFn } : {})}
        />
      </div>

      {item.url && (
        <div className="contents" onClick={stop}>
        <Dialog open={watching} onOpenChange={setWatching}>
          <DialogContent
            className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10"
            onClick={stop}
            aria-describedby={undefined}
          >
            <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
            <div className="aspect-[9/16] max-h-[78vh] w-full overflow-hidden rounded-md bg-black">
              {watching && <ReelPosterPreview outputId={item.id} src={item.url} posterUrl={item.posterUrl}  fallbackTitle={item.hook} />}
            </div>
          </DialogContent>
        </Dialog>
        </div>
      )}

      {canPublish && (
        <div className="contents" onClick={stop}>
          <PublishTargetsDialog
            open={publishing}
            onOpenChange={(open) => {
              setPublishing(open);
              if (!open) {
                setPublishError(null);
                setMusicNeedFacebook(false);
              }
            }}
            connected={networks}
            locked={locked}
            publications={publications}
            mode="now"
            busy={publishBusy}
            error={publishError}
            onConfirm={(platforms, track, reels, accountIds) => void sendPublish(platforms, track, reels, accountIds)}
            {...(reelsDefault ? { reelsDefault } : {})}
            {...(music && !originalSound ? { music, musicNeedFacebook } : {})}
            {...(publishQueuedUpload ? { allowScheduled: true } : {})}
            {...(onOpenProfile ? { onOpenProfile: () => onOpenProfile("instagram") } : {})}
          />
        </div>
      )}
    </div>
  );
}



function PublishStateBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex min-h-6 min-w-0 max-w-full items-center whitespace-normal break-words rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium leading-tight text-foreground">
      {label}
    </span>
  );
}

function platformStatusTime(row: PlatformPublication, locale: string): string {
  const iso =
    row.status === "published" ? (row.publishedAt || row.scheduledFor || "") : (row.scheduledFor || "");
  return iso ? formatSlotTime(iso, locale) : "";
}

function PlatformPublishStatusList({
  publications,
  locale,
  heading,
  labels,
  canRetry,
  retryBusy,
  onRetry,
}: {
  publications: PlatformPublication[];
  locale: string;
  heading?: string;
  labels: {
    instagram: string;
    tiktok: string;
    facebook?: string;
    published: string;
    scheduled: string;
    publishing: string;
    failed: string;
    retry: string;
    openPost: string;
    errors: Record<PublishErrorCode, string>;
  };
  canRetry: boolean;
  retryBusy: boolean;
  onRetry: (platform: PublishNetwork, accountId?: string | null) => void;
}) {
  const visible = publications.filter((row) => row.status !== "none");
  // Несколько аккаунтов одной сети (0046): подписываем строку @username аккаунта.
  const { socialAccounts = [] } = usePublishAccess();
  const accountOf = (row: PlatformPublication): HandleAccount | null => {
    const acc =
      (row.accountId ? socialAccounts.find((item) => item.id === row.accountId) : undefined) ??
      socialAccounts.find((item) => item.platform === row.platform && item.username);
    return acc?.username ? { platform: row.platform, username: acc.username } : null;
  };
  if (!visible.length) return null;
  return (
    <div className="mt-2.5 border-t border-border/70 pt-2.5" onClick={stopBubble}>
      {heading ? (
        <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">{heading}</div>
      ) : null}
      <ul className="flex min-w-0 max-w-full flex-col gap-1.5">
      {visible.map((row) => {
        const name =
          row.platform === "instagram"
            ? labels.instagram
            : row.platform === "facebook"
              ? (labels.facebook ?? "Facebook")
              : labels.tiktok;
        const account = accountOf(row);
        const time = platformStatusTime(row, locale);
        const chip =
          row.status === "published"
            ? time
              ? `${labels.published} · ${time}`
              : labels.published
            : row.status === "scheduled"
              ? time
                ? `${labels.scheduled} · ${time}`
                : labels.scheduled
              : row.status === "publishing"
                ? labels.publishing
                : null;
        return (
          <li
            key={`${row.platform}:${row.accountId ?? ""}`}
            className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 text-[11px] leading-snug"
          >
            <span
              className="inline-flex min-w-0 max-w-full items-center gap-1 font-semibold text-foreground"
              title={row.accountId ? `${name} · ID: ${row.accountId}` : name}
            >
              <PlatformIcon platform={row.platform} />
              <span className="min-w-0 truncate">{account ? `@${account.username.replace(/^@/, "")}` : name}</span>
            </span>
            {row.status === "published" && chip ? (
              row.postUrl ? (
                <a
                  href={row.postUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-6 max-w-full items-center whitespace-normal break-words rounded-full bg-muted px-2 text-[10px] font-semibold text-foreground hover:bg-muted/80"
                >
                  {chip}
                  <span className="sr-only">, {labels.openPost}</span>
                </a>
              ) : (
                <PublishStateBadge label={chip} />
              )
            ) : row.status === "scheduled" || row.status === "publishing" ? (
              <PublishStateBadge
                label={
                  row.zernioPostId
                    ? `${chip ?? labels.scheduled} · #${row.zernioPostId.slice(-6)}`
                    : (chip ?? labels.scheduled)
                }
              />
            ) : (
              <span className="min-w-0 max-w-full break-words text-destructive">
                <span className="inline-flex h-6 items-center rounded-full bg-destructive/10 px-2 text-[10px] font-semibold">
                  {labels.failed}
                </span>
                {` - ${publishErrorMessage(row.error, labels.errors)}`}
                {canRetry ? (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="font-semibold underline underline-offset-2 disabled:opacity-60"
                      disabled={retryBusy}
                      onClick={() => onRetry(row.platform, row.accountId)}
                    >
                      {labels.retry}
                    </button>
                  </>
                ) : null}
              </span>
            )}
          </li>
        );
      })}
      </ul>
    </div>
  );
}

function stopBubble(e: MouseEvent) {
  e.stopPropagation();
}
