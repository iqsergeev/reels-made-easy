import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  Copy,
  Download,
  LoaderCircle,
  Lock,
  Scissors,
  Send,
  Trash2,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { formatWait, msUntilNextUtcDay } from "@/lib/daily-limit";
import { ProfileGate } from "./ProfileGate";
import { CUT_CAPTION_MAX, formatClipTime, parseYoutubeId } from "@/lib/video-cuts";
import {
  deleteVideoCut,
  listVideoCuts,
  saveVideoCutClip,
  startVideoCut,
  type VideoCutClip,
  type VideoCutJob,
} from "@/lib/video-cuts.functions";
import { placeVideoCutClips } from "@/lib/video-cuts-calendar.functions";
import type { CutPlaceError } from "@/lib/video-cuts-calendar";
import { publishOutputs } from "@/lib/cabinet.functions";
import {
  DEFAULT_SLOT_TIMES,
  formatSlotStamp,
  moscowDateKey,
  moscowSlotUtc,
} from "@/lib/calendar-slots";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import { publishErrorMessage } from "@/lib/publish-status";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { lockedNetworks, withoutLocked } from "@/lib/account-addons";
import { PublishTargetsDialog } from "./PublishTargetsDialog";
import { errorLabels } from "./CalendarReelCard";
import { usePublishAccess } from "./publish-access-context";
import { useReelsModeDefault } from "./reels-mode-context";

const POLL_MS = 8000;

const NO_NETWORKS: ConnectedNetworks = { instagram: null, tiktok: null };

/** Публикация и календарь для клипов (0042): то же, что у «Опубликовать» в календаре. */
export type VideoCutsPublishProps = {
  /** Подключённые соцсети - как у карточки календаря. */
  connected?: ConnectedNetworks;
  /** Время слотов из «Профиля» (по Москве). */
  slots?: readonly string[];
  music?: InstagramMusicApi;
  /** Открыть «Профиль» → соцсети, чтобы подключить аккаунт. */
  onOpenNetworks?: () => void;
  onOpenCalendar?: () => void;
  /** Клипы поставили в календарь или отправили в публикацию - обновить кабинет. */
  onCalendarChanged?: () => void;
};

/**
 * «Нарезка видео»: ссылка на YouTube → воркер режет 3-5 клипов 1080×1920 → человек
 * смотрит, правит подписи, отмечает нужные и сам решает: скачать, поставить в календарь
 * или опубликовать сейчас. Ничего не публикуется само, автопилот клипы не трогает.
 */
export function VideoCutsStudio({
  locked = false,
  onOpenPlan,
  ...publish
}: { locked?: boolean; onOpenPlan?: () => void } & VideoCutsPublishProps = {}) {
  if (locked) return <VideoCutsLocked onOpenPlan={onOpenPlan} />;
  return <VideoCutsWork publish={publish} />;
}

/**
 * Без подписки: вкладка видна, но работать нельзя - поле выключено, кнопка ведёт к тарифам
 * (как DemoPaywall: ProfileGate → «Подписка»). Сервер всё равно отказывает (subscription_required).
 */
function VideoCutsLocked({ onOpenPlan }: { onOpenPlan?: (() => void) | undefined }) {
  const t = useT();
  return (
    <section
      aria-label={t.videoCuts.title}
      className="max-w-[760px]"
      data-testid="video-cuts-locked"
    >
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold leading-tight">{t.videoCuts.lockedTitle}</h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t.videoCuts.lockedBody}
        </p>
        <fieldset disabled className="mt-4 opacity-60" aria-hidden="true">
          <label htmlFor="video-cut-url-locked" className="text-sm font-semibold">
            {t.videoCuts.urlLabel}
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              id="video-cut-url-locked"
              type="url"
              placeholder={t.videoCuts.urlPlaceholder}
              className="h-11 flex-1"
              tabIndex={-1}
              readOnly
            />
            <Button type="button" className="h-11 sm:w-auto" tabIndex={-1}>
              <Scissors className="size-4" aria-hidden="true" />
              {t.videoCuts.start}
            </Button>
          </div>
        </fieldset>
      </div>
      {onOpenPlan && (
        <ProfileGate
          className="mt-4"
          tone="accent"
          text={t.videoCuts.lockedGate}
          action={t.profile.toPlan}
          onAction={onOpenPlan}
        />
      )}
    </section>
  );
}

function VideoCutsWork({ publish }: { publish: VideoCutsPublishProps }) {
  const { lang } = useLang();
  const t = useT();
  const start = useServerFn(startVideoCut);
  const list = useServerFn(listVideoCuts);
  const [url, setUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState<VideoCutJob[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await list();
      setJobs(res.jobs);
    } catch (e) {
      console.error("video cuts load failed", e);
      setJobs((j) => j ?? []);
    }
  }, [list]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = jobs?.some((j) => j.status === "queued" || j.status === "processing") ?? false;
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [active, refresh]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!parseYoutubeId(url)) {
      setError(t.videoCuts.errInvalid);
      return;
    }
    setSending(true);
    try {
      const res = await start({ data: { url } });
      if (res.ok) {
        setUrl("");
        await refresh();
      } else {
        setError(
          res.error === "invalid_url"
            ? t.videoCuts.errInvalid
            : res.error === "busy"
              ? t.videoCuts.errBusy
              : res.error === "daily_limit"
                ? t.videoCuts.errDaily(formatWait(res.retryMs ?? msUntilNextUtcDay(), lang))
                : res.error === "subscription_required"
                  ? t.videoCuts.errPaid
                  : t.videoCuts.errSave,
        );
      }
    } catch {
      setError(t.videoCuts.errSave);
    } finally {
      setSending(false);
    }
  };

  const [latest, ...older] = jobs ?? [];

  return (
    <section aria-label={t.videoCuts.title} className="max-w-[980px]">
      <form
        onSubmit={(e) => void submit(e)}
        className="max-w-[760px] rounded-lg border border-border bg-card p-4"
      >
        <label htmlFor="video-cut-url" className="text-sm font-semibold">
          {t.videoCuts.urlLabel}
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Input
            id="video-cut-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={t.videoCuts.urlPlaceholder}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-11 flex-1"
            aria-invalid={Boolean(error)}
          />
          <Button type="submit" className="h-11 sm:w-auto" disabled={sending || !url.trim()}>
            {sending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Scissors className="size-4" aria-hidden="true" />
            )}
            {sending ? t.videoCuts.starting : t.videoCuts.start}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-destructive">
            {error}
          </p>
        )}
        <p className="mt-3 text-[12px] leading-snug text-muted-foreground">{t.videoCuts.rights}</p>
      </form>

      {jobs === null && (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        </div>
      )}
      {jobs && jobs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">{t.videoCuts.empty}</p>
      )}
      {latest && <CutJobCard key={latest.id} job={latest} onChanged={refresh} publish={publish} />}
      {older.length > 0 && (
        <>
          <h3 className="mt-10 text-[17px] font-semibold">{t.videoCuts.history}</h3>
          {older.map((job) => (
            <CutJobCard key={job.id} job={job} onChanged={refresh} publish={publish} compact />
          ))}
        </>
      )}
    </section>
  );
}

function CutJobCard({
  job,
  onChanged,
  publish,
  compact = false,
}: {
  job: VideoCutJob;
  onChanged: () => Promise<void>;
  publish: VideoCutsPublishProps;
  compact?: boolean;
}) {
  const t = useT();
  const remove = useServerFn(deleteVideoCut);
  const place = useServerFn(placeVideoCutClips);
  const publishReels = useServerFn(publishOutputs);
  const saveClip = useServerFn(saveVideoCutClip);
  const reelsDefault = useReelsModeDefault();
  const access = usePublishAccess();
  const networks = publish.connected ?? NO_NETWORKS;
  const lockedList = lockedNetworks(networks, access);
  const openNetworks = withoutLocked(networks, lockedList) as ConnectedNetworks;
  const anyConnected = Boolean(networks.instagram || networks.tiktok || networks.facebook);
  const anyOpen = Boolean(openNetworks.instagram || openNetworks.tiktok || openNetworks.facebook);
  /** Есть аккаунты, но все без доплаты: только «Скачать» и «Скопировать подпись». */
  const addonOnly = anyConnected && !anyOpen && lockedList.length > 0;
  const slotTimes = publish.slots?.length ? publish.slots : DEFAULT_SLOT_TIMES;
  /** Несохранённые правки подписей: перед календарём и публикацией сохраняем их. */
  const drafts = useRef(new Map<string, string>());
  const [dialog, setDialog] = useState<"calendar" | "now" | null>(null);
  const [whenMode, setWhenMode] = useState<"nearest" | "at">("nearest");
  const [day, setDay] = useState(() => moscowDateKey());
  const [time, setTime] = useState<string>(() => slotTimes[0] ?? "09:00");
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [musicNeedFacebook, setMusicNeedFacebook] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
    calendar?: boolean;
  } | null>(null);
  const [clips, setClips] = useState<VideoCutClip[]>(job.clips);
  const [open, setOpen] = useState(!compact);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setClips(job.clips), [job.clips]);

  const picked = clips.filter((c) => c.selected);
  const title = job.title || job.sourceUrl;
  /** Выбранные, которых ещё нет в календаре. */
  const toPlace = picked.filter((c) => !c.calendar);
  /** Выбранные, которые ещё не ушли в соцсети. */
  const toPublish = picked.filter(
    (c) => c.calendar?.publishStatus !== "published" && c.calendar?.publishStatus !== "scheduled",
  );

  const placeError = (code: CutPlaceError): string =>
    code === "past"
      ? t.videoCuts.errPast
      : code === "calendar_full"
        ? t.videoCuts.errCalendarFull
        : code === "subscription_required"
          ? t.videoCuts.errPaid
          : t.videoCuts.errCalendar;

  /** Подписи, которые поправили, но не сохранили, - сохраняем перед отправкой. */
  const flushDrafts = async (list: VideoCutClip[]) => {
    for (const c of list) {
      const draft = drafts.current.get(c.id);
      if (draft === undefined || draft.trim() === c.caption.trim() || !draft.trim()) continue;
      const res = await saveClip({ data: { clipId: c.id, caption: draft } });
      if (res.ok) {
        drafts.current.delete(c.id);
        setClips((cur) => cur.map((x) => (x.id === c.id ? { ...x, caption: res.caption } : x)));
      }
    }
  };

  const openDialog = (kind: "calendar" | "now") => {
    setDialogError(null);
    setMusicNeedFacebook(false);
    setNotice(null);
    if (kind === "calendar") {
      setWhenMode("nearest");
      setDay(moscowDateKey());
      setTime(slotTimes[0] ?? "09:00");
    }
    setDialog(kind);
  };

  const pickedAt = (): string | undefined => {
    const [y, m, d] = day.split("-").map(Number);
    if (!y || !m || !d) return undefined;
    return moscowSlotUtc({ year: y, month: m, day: d }, time).toISOString();
  };

  const toCalendar = async (
    platforms: PublishNetwork[],
    track?: MusicChoice,
    reels?: InstagramReelsSetting,
    accountIds?: string[],
  ) => {
    if (!toPlace.length) return;
    setBusy(true);
    setDialogError(null);
    try {
      await flushDrafts(toPlace);
      const at = whenMode === "at" ? pickedAt() : undefined;
      if (whenMode === "at" && (!at || Date.parse(at) <= Date.now())) {
        setDialogError(t.videoCuts.errPast);
        return;
      }
      const res = await place({
        data: {
          jobId: job.id,
          clipIds: toPlace.map((c) => c.id),
          mode: whenMode,
          ...(at ? { at } : {}),
        },
      });
      if (!res.ok) {
        setDialogError(placeError(res.error));
        return;
      }
      const fresh = res.placements.filter((p) => toPlace.some((c) => c.id === p.clipId));
      let text = t.videoCuts.placedOk(fresh.length);
      let kind: "ok" | "error" = "ok";
      if (platforms.length && fresh.length) {
        const pub = await publishReels({
          data: {
            batchId: res.batchId,
            outputIds: fresh.map((p) => p.outputId),
            mode: "schedule",
            periodDays: 7,
            platforms,
            ...(accountIds !== undefined ? { accountIds } : {}),
            ...(track
              ? { music: { audioId: track.audioId, keepVideoSound: track.keepVideoSound } }
              : {}),
            ...(reels ? { reels } : {}),
          },
        });
        if (!pub.ok) {
          text = t.videoCuts.placedPublishFailed;
          kind = "error";
        }
      }
      setDialog(null);
      setNotice({ kind, text, calendar: true });
      await onChanged();
      publish.onCalendarChanged?.();
    } catch {
      setDialogError(t.videoCuts.errCalendar);
    } finally {
      setBusy(false);
    }
  };

  const publishNow = async (
    platforms: PublishNetwork[],
    track?: MusicChoice,
    reels?: InstagramReelsSetting,
    accountIds?: string[],
  ) => {
    if (!toPublish.length) return;
    if (!platforms.length) {
      setDialogError(t.calendar.publishEmpty);
      return;
    }
    setBusy(true);
    setDialogError(null);
    try {
      await flushDrafts(toPublish);
      // Клипы не из календаря встают туда «на сейчас» - так публикация видна в календаре.
      const res = await place({
        data: { jobId: job.id, clipIds: toPublish.map((c) => c.id), mode: "now" },
      });
      if (!res.ok) {
        setDialogError(placeError(res.error));
        return;
      }
      const pub = await publishReels({
        data: {
          batchId: res.batchId,
          outputIds: res.placements.map((p) => p.outputId),
          mode: "now",
          periodDays: 7,
          platforms,
          ...(accountIds !== undefined ? { accountIds } : {}),
          ...(track
            ? { music: { audioId: track.audioId, keepVideoSound: track.keepVideoSound } }
            : {}),
          ...(reels ? { reels } : {}),
        },
      });
      await onChanged();
      publish.onCalendarChanged?.();
      if (!pub.ok) {
        setMusicNeedFacebook(pub.error === "music_login");
        setDialogError(publishErrorMessage(pub.error, errorLabels(t)));
        return;
      }
      setDialog(null);
      setNotice({ kind: "ok", text: t.videoCuts.publishedOk, calendar: true });
    } catch {
      setDialogError(t.calendar.publishError);
    } finally {
      setBusy(false);
    }
  };

  const downloadPicked = async () => {
    for (const c of picked) {
      const href = c.downloadUrl || c.url;
      if (!href) continue;
      const a = document.createElement("a");
      a.href = href;
      a.download = `clip-${c.sequence}.mp4`;
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      await new Promise((r) => setTimeout(r, 700));
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await remove({ data: { jobId: job.id } });
      await onChanged();
    } finally {
      setDeleting(false);
      setConfirm(false);
    }
  };

  return (
    <article
      className="mt-6 rounded-lg border border-border bg-card p-4"
      data-testid="video-cut-job"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] text-muted-foreground">{t.videoCuts.source}</p>
          <a
            href={job.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="block break-words text-[15px] font-semibold leading-snug hover:underline"
          >
            {title}
          </a>
        </div>
        <div className="flex items-center gap-1.5">
          {compact && job.status === "ready" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setOpen((v) => !v)}
            >
              {t.videoCuts.clipsToggle(clips.length)}
            </Button>
          )}
          {job.status !== "processing" && !confirm && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-[12px] text-muted-foreground hover:text-destructive"
              onClick={() => setConfirm(true)}
            >
              <Trash2 aria-hidden="true" /> {t.videoCuts.delete}
            </Button>
          )}
        </div>
      </div>
      {confirm && (
        <div className="mt-3 rounded-md border border-border bg-muted/40 p-2" role="group">
          <p className="text-[12px] leading-snug">{t.videoCuts.deleteConfirm}</p>
          <div className="mt-2 flex gap-1.5">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              disabled={deleting}
              onClick={() => void doDelete()}
            >
              {deleting && <LoaderCircle className="size-4 animate-spin" />}
              {t.videoCuts.deleteYes}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setConfirm(false)}
            >
              {t.videoCuts.deleteNo}
            </Button>
          </div>
        </div>
      )}

      {(job.status === "queued" || job.status === "processing") && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          {job.status === "queued" ? t.videoCuts.queued : t.videoCuts.processing}
        </p>
      )}
      {job.status === "failed" && (
        <div
          className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 p-3"
          role="alert"
        >
          <p className="text-sm font-semibold">{t.videoCuts.failed}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {t.videoCuts.fail[(job.failCode ?? "other") as keyof typeof t.videoCuts.fail] ??
              t.videoCuts.fail.other}
          </p>
        </div>
      )}

      {job.status === "ready" && open && (
        <>
          <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
            {t.videoCuts.review}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {clips.map((clip) => (
              <CutClipCard
                key={clip.id}
                clip={clip}
                onChange={(next) =>
                  setClips((list) => list.map((c) => (c.id === next.id ? next : c)))
                }
                onDraft={(draft) => drafts.current.set(clip.id, draft)}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-[13px] text-muted-foreground">
              {t.videoCuts.selected(picked.length, clips.length)}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={picked.length === 0}
              onClick={() => void downloadPicked()}
            >
              <Download aria-hidden="true" /> {t.videoCuts.downloadSelected(picked.length)}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={toPlace.length === 0}
              onClick={() => openDialog("calendar")}
              data-testid="video-cuts-to-calendar"
            >
              <CalendarPlus aria-hidden="true" /> {t.videoCuts.toCalendar(toPlace.length)}
            </Button>
            {!addonOnly && (
              <Button
                type="button"
                size="sm"
                disabled={toPublish.length === 0}
                onClick={() => openDialog("now")}
                data-testid="video-cuts-publish-now"
              >
                <Send aria-hidden="true" /> {t.videoCuts.publishNow(toPublish.length)}
              </Button>
            )}
          </div>
          {addonOnly && (
            <p
              className="mt-2 text-[12px] leading-snug text-muted-foreground"
              data-testid="video-cuts-addon-only"
            >
              {t.addons.unpaid}
            </p>
          )}
          {picked.length > 0 && toPlace.length === 0 && (
            <p className="mt-2 text-[12px] text-muted-foreground">
              {t.videoCuts.alreadyInCalendar}
            </p>
          )}
          {notice && (
            <div
              role={notice.kind === "error" ? "alert" : "status"}
              className={`mt-3 flex flex-wrap items-center gap-2 text-[13px] ${notice.kind === "error" ? "text-destructive" : "text-brand"}`}
            >
              <span>{notice.text}</span>
              {notice.calendar && publish.onOpenCalendar && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={publish.onOpenCalendar}
                >
                  {t.videoCuts.openCalendar}
                </Button>
              )}
            </div>
          )}
          <PublishTargetsDialog
            open={dialog === "calendar"}
            onOpenChange={(v) => !v && !busy && setDialog(null)}
            title={t.videoCuts.calendarTitle}
            confirmLabel={t.videoCuts.calendarConfirm}
            allowEmpty
            emptyHint={t.videoCuts.calendarOnlyHint}
            connected={networks}
            locked={lockedList}
            mode="schedule"
            busy={busy}
            error={dialogError}
            onConfirm={(platforms, track, reels, accountIds) => void toCalendar(platforms, track, reels, accountIds)}
            {...(reelsDefault ? { reelsDefault } : {})}
            {...(publish.music ? { music: publish.music, musicNeedFacebook } : {})}
            {...(publish.onOpenNetworks ? { onOpenProfile: publish.onOpenNetworks } : {})}
          >
            <fieldset className="flex flex-col gap-2" disabled={busy}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`cut-when-${job.id}`}
                  checked={whenMode === "nearest"}
                  onChange={() => setWhenMode("nearest")}
                  className="accent-[var(--peach)]"
                />
                {t.videoCuts.whenNearest}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`cut-when-${job.id}`}
                  checked={whenMode === "at"}
                  onChange={() => setWhenMode("at")}
                  className="accent-[var(--peach)]"
                />
                {t.videoCuts.whenPick}
              </label>
              {whenMode === "at" && (
                <div className="flex flex-wrap gap-2 pl-6">
                  <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                    {t.videoCuts.pickDay}
                    <Input
                      type="date"
                      value={day}
                      min={moscowDateKey()}
                      onChange={(e) => setDay(e.target.value)}
                      className="h-10 w-[170px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                    {t.videoCuts.pickTime}
                    <select
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                    >
                      {slotTimes.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="w-full text-[12px] leading-snug text-muted-foreground">
                    {t.videoCuts.pickHint}
                  </p>
                </div>
              )}
              <p className="pt-1 text-[15px] font-semibold">{t.videoCuts.calendarNetworks}</p>
            </fieldset>
          </PublishTargetsDialog>
          <PublishTargetsDialog
            open={dialog === "now"}
            onOpenChange={(v) => !v && !busy && setDialog(null)}
            connected={networks}
            locked={lockedList}
            mode="now"
            busy={busy}
            error={dialogError}
            onConfirm={(platforms, track, reels, accountIds) => void publishNow(platforms, track, reels, accountIds)}
            {...(reelsDefault ? { reelsDefault } : {})}
            {...(publish.music ? { music: publish.music, musicNeedFacebook } : {})}
            {...(publish.onOpenNetworks ? { onOpenProfile: publish.onOpenNetworks } : {})}
          />
        </>
      )}
    </article>
  );
}

function CutClipCard({
  clip,
  onChange,
  onDraft,
}: {
  clip: VideoCutClip;
  onChange: (clip: VideoCutClip) => void;
  onDraft?: (draft: string) => void;
}) {
  const t = useT();
  const save = useServerFn(saveVideoCutClip);
  const [draft, setDraft] = useState(clip.caption);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => setDraft(clip.caption), [clip.caption]);
  useEffect(
    () => () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const dirty = draft.trim() !== clip.caption.trim();

  const saveCaption = async () => {
    setState("saving");
    try {
      const res = await save({ data: { clipId: clip.id, caption: draft } });
      if (res.ok) {
        onChange({ ...clip, caption: res.caption });
        setState("saved");
      } else setState("error");
    } catch {
      setState("error");
    }
  };

  const toggle = async (selected: boolean) => {
    onChange({ ...clip, selected });
    try {
      const res = await save({ data: { clipId: clip.id, selected } });
      if (!res.ok) onChange({ ...clip, selected: !selected });
    } catch {
      onChange({ ...clip, selected: !selected });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const id = `cut-clip-${clip.id}`;
  return (
    <div
      className="flex flex-col rounded-lg border border-border bg-background p-3"
      data-testid="video-cut-clip"
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${id}-pick`}
          className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold"
        >
          <Checkbox
            id={`${id}-pick`}
            checked={clip.selected}
            onCheckedChange={(v) => void toggle(v === true)}
          />
          {t.videoCuts.clip(clip.sequence)}
        </label>
        <span className="text-[12px] text-muted-foreground">
          {t.videoCuts.range(formatClipTime(clip.startSec), formatClipTime(clip.endSec))}
        </span>
      </div>
      <div className="mx-auto mt-2 aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-md bg-black">
        {clip.url && (
          <video
            src={`${resolveBrowserStorageUrl(clip.url)}#t=0.5`}
            controls
            playsInline
            preload="metadata"
            className="size-full object-contain"
          />
        )}
      </div>
      <label
        htmlFor={`${id}-caption`}
        className="mt-3 text-[12px] font-semibold text-muted-foreground"
      >
        {t.videoCuts.caption}
      </label>
      <Textarea
        id={`${id}-caption`}
        value={draft}
        maxLength={CUT_CAPTION_MAX}
        rows={5}
        onChange={(e) => {
          setDraft(e.target.value);
          onDraft?.(e.target.value);
          setState("idle");
        }}
        className="mt-1 text-[13px] leading-snug"
      />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          className="h-8 px-2.5 text-[12px]"
          disabled={!dirty || state === "saving" || !draft.trim()}
          onClick={() => void saveCaption()}
        >
          {state === "saving" && <LoaderCircle className="size-4 animate-spin" />}
          {t.videoCuts.save}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-[12px]"
          onClick={() => void copy()}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{" "}
          {copied ? t.videoCuts.copied : t.videoCuts.copy}
        </Button>
        {(clip.downloadUrl || clip.url) && (
          <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-[12px]">
            <a
              href={clip.downloadUrl || clip.url || undefined}
              download={`clip-${clip.sequence}.mp4`}
              target="_blank"
              rel="noreferrer"
            >
              <Download aria-hidden="true" /> {t.videoCuts.download}
            </a>
          </Button>
        )}
      </div>
      {clip.calendar?.scheduledFor && (
        <p
          className="mt-2 text-[12px] leading-snug text-muted-foreground"
          data-testid="video-cut-in-calendar"
        >
          {t.videoCuts.inCalendar(formatSlotStamp(clip.calendar.scheduledFor, t.locale))}
          {clip.calendar.publishStatus === "scheduled"
            ? ` · ${t.videoCuts.statusScheduled}`
            : clip.calendar.publishStatus === "published"
              ? ` · ${t.videoCuts.statusPublished}`
              : clip.calendar.publishStatus === "failed"
                ? ` · ${t.videoCuts.statusFailed}`
                : ""}
        </p>
      )}
      {state === "saved" && !dirty && (
        <p className="mt-1 text-[12px] text-muted-foreground">{t.videoCuts.saved}</p>
      )}
      {state === "error" && (
        <p role="alert" className="mt-1 text-[12px] text-destructive">
          {t.videoCuts.saveError}
        </p>
      )}
    </div>
  );
}
