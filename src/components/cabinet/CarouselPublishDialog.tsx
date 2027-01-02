import { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Settings2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { CarouselDoc } from "@/lib/carousel";
import {
  CAROUSEL_MAX_PUBLISH_SLIDES,
  carouselPublishStatusLabel,
  networkDisplayName,
  readCarouselPublishMeta,
  type CarouselPublishAccountOption,
} from "@/lib/carousel-publish";
import {
  getCarouselPublishAccounts,
  publishCarouselNow,
  scheduleCarouselPublish,
  syncCarouselPublishStatus,
} from "@/lib/carousel-publish.functions";
import {
  defaultPlanSlot,
  formatPlanLabel,
  isFutureSlot,
  mskDayOffset,
  mskIso,
  mskParts,
} from "@/lib/mediaplan-send";

const COPY = {
  ru: {
    title: "Опубликовать карусель",
    subtitle: (slides: number, aspect: string) => `${slides} сл. · формат ${aspect} · публикация в подключённые аккаунты`,
    limitNote: (max: number) => `Будут отправлены первые ${max} слайдов.`,
    accountsLabel: "Куда публиковать",
    loadingAccounts: "Проверяю подключённые аккаунты...",
    noAccountsTitle: "Аккаунты для публикации не подключены",
    noAccountsText: "Подключи аккаунт в разделе «Модули», чтобы публиковать карусели вручную и по расписанию в Медиаплане.",
    openModules: "Открыть Модули",
    accountLocked: "Активируй в «Модулях»",
    captionLabel: "Подпись к посту",
    captionPlaceholder: "Добавь описание и призыв к действию...",
    modeNow: "Сейчас",
    modeSchedule: "В медиаплан",
    today: "Сегодня",
    tomorrow: "Завтра",
    in2: "Через 2 дня",
    date: "Дата",
    time: "Время (МСК)",
    cancel: "Отмена",
    submitNow: "Опубликовать сейчас",
    submitSchedule: "Запланировать",
    busyNow: "Готовлю слайды и публикую...",
    busySchedule: "Готовлю слайды и ставлю в план...",
    selectAccount: "Выбери хотя бы один аккаунт.",
    pastTime: "Выбери дату и время в будущем.",
    doneNow: "Карусель отправлена на публикацию.",
    doneSchedule: (when: string) => `Карусель поставлена в медиаплан - ${when}.`,
    errorGeneric: "Не удалось отправить карусель. Попробуй ещё раз.",
    errorAddon: "Нужно активировать аккаунт в разделе «Модули».",
    refreshStatus: "Обновить статус",
    openPost: "Открыть пост",
    statusPrefix: "Статус:",
  },
  en: {
    title: "Publish carousel",
    subtitle: (slides: number, aspect: string) => `${slides} slides · ${aspect} · publish to connected accounts`,
    limitNote: (max: number) => `First ${max} slides will be published.`,
    accountsLabel: "Target accounts",
    loadingAccounts: "Checking connected accounts...",
    noAccountsTitle: "No publishing accounts connected",
    noAccountsText: "Connect an account in Modules to publish carousels manually or via Media Plan.",
    openModules: "Open Modules",
    accountLocked: "Activate in Modules",
    captionLabel: "Post caption",
    captionPlaceholder: "Add a caption and call to action...",
    modeNow: "Publish now",
    modeSchedule: "Schedule",
    today: "Today",
    tomorrow: "Tomorrow",
    in2: "In 2 days",
    date: "Date",
    time: "Time (MSK)",
    cancel: "Cancel",
    submitNow: "Publish now",
    submitSchedule: "Schedule post",
    busyNow: "Rendering slides and publishing...",
    busySchedule: "Rendering slides and scheduling...",
    selectAccount: "Select at least one account.",
    pastTime: "Pick a future date and time.",
    doneNow: "Carousel sent for publication.",
    doneSchedule: (when: string) => `Carousel scheduled - ${when}.`,
    errorGeneric: "Could not publish carousel. Try again.",
    errorAddon: "Activate this account in Modules first.",
    refreshStatus: "Refresh status",
    openPost: "Open post",
    statusPrefix: "Status:",
  },
} as const;

export function CarouselPublishDialog({
  open,
  contentId,
  doc,
  params,
  aspect = "3:4",
  locale = "ru-RU",
  initialMode = "now",
  initialDay,
  onBack,
  onDone,
  onPlanWithoutAccounts,
  onClose,
  onOpenModules,
  onPublished,
  initialAccounts,
}: {
  open: boolean;
  contentId: string;
  doc: CarouselDoc;
  params?: Record<string, unknown> | null;
  aspect?: "3:4" | "4:5" | "1:1";
  locale?: string;
  initialMode?: "now" | "schedule";
  onClose: () => void;
  onOpenModules?: (() => void) | undefined;
  onPublished?: ((updatedParams: Record<string, unknown>) => void) | undefined;
  initialAccounts?: { hasKey: boolean; accounts: CarouselPublishAccountOption[] } | undefined;
  initialDay?: string | undefined;
  onBack?: (() => void) | undefined;
  onDone?: ((mode: "now" | "schedule") => void) | undefined;
  onPlanWithoutAccounts?: (() => void) | undefined;
}) {
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const meta = readCarouselPublishMeta(params);
  const nowMs = Date.now();
  const initialSlot = mskParts(
    meta.scheduledFor && isFutureSlot(meta.scheduledFor, nowMs) ? meta.scheduledFor : defaultPlanSlot(nowMs),
  );

  const [loadingAccounts, setLoadingAccounts] = useState(!initialAccounts);
  const [hasKey, setHasKey] = useState(initialAccounts?.hasKey ?? false);
  const [accounts, setAccounts] = useState<CarouselPublishAccountOption[]>(initialAccounts?.accounts ?? []);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    meta.accountIds.length
      ? meta.accountIds
      : (initialAccounts?.accounts ?? []).filter((a) => a.covered).map((a) => a.id),
  );
  const [caption, setCaption] = useState(meta.caption ?? doc.caption ?? doc.slides[0]?.title ?? "");
  const [mode, setMode] = useState<"now" | "schedule">(initialMode);
  const [date, setDate] = useState(initialDay ?? initialSlot.date);
  const [time, setTime] = useState(initialSlot.time);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const freshMeta = readCarouselPublishMeta(params);
    setCaption(freshMeta.caption ?? doc.caption ?? doc.slides[0]?.title ?? "");
    setMode(initialMode);
    const slot = mskParts(
      freshMeta.scheduledFor && isFutureSlot(freshMeta.scheduledFor, Date.now())
        ? freshMeta.scheduledFor
        : defaultPlanSlot(Date.now()),
    );
    setDate(initialDay ?? slot.date);
    setTime(slot.time);
    setError(null);
    setNotice(null);

    if (initialAccounts) {
      setHasKey(initialAccounts.hasKey);
      setAccounts(initialAccounts.accounts);
      setSelectedIds(
        freshMeta.accountIds.length
          ? freshMeta.accountIds
          : initialAccounts.accounts.filter((a) => a.covered).map((a) => a.id),
      );
      setLoadingAccounts(false);
      return;
    }

    let alive = true;
    setLoadingAccounts(true);
    getCarouselPublishAccounts()
      .then((res) => {
        if (!alive) return;
        setHasKey(Boolean(res?.hasKey));
        const list = res?.accounts ?? [];
        setAccounts(list);
        const preselected = freshMeta.accountIds.filter((id) => list.some((a) => a.id === id && a.covered));
        setSelectedIds(preselected.length ? preselected : list.filter((a) => a.covered).map((a) => a.id));
      })
      .catch(() => {
        if (!alive) return;
        setHasKey(false);
        setAccounts([]);
      })
      .finally(() => {
        if (alive) setLoadingAccounts(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, contentId]);

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setError(null);
  };

  const handleOpenModules = () => {
    onClose();
    if (onOpenModules) {
      onOpenModules();
    } else if (typeof window !== "undefined") {
      window.location.href = "/cabinet?section=modules";
    }
  };

  const handleRefreshStatus = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await syncCarouselPublishStatus({ data: { id: contentId } });
      if (res?.ok && res.params) {
        onPublished?.(res.params);
      }
    } catch {
      setError(c.errorGeneric);
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedIds.length) {
      setError(c.selectAccount);
      return;
    }
    let scheduledIso: string | null = null;
    if (mode === "schedule") {
      scheduledIso = mskIso(date, time);
      if (!scheduledIso || !isFutureSlot(scheduledIso, Date.now())) {
        setError(c.pastTime);
        return;
      }
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res =
        mode === "now"
          ? await publishCarouselNow({
              data: { id: contentId, accountIds: selectedIds, caption, aspect },
            })
          : await scheduleCarouselPublish({
              data: {
                id: contentId,
                accountIds: selectedIds,
                scheduledFor: scheduledIso!,
                caption,
                aspect,
              },
            });
      if (!res?.ok) {
        if (res?.error === "addon_required") setError(c.errorAddon);
        else if (res?.error === "no_key" || res?.error === "no_accounts") setError(c.noAccountsText);
        else if (res?.error === "invalid_schedule") setError(c.pastTime);
        else setError(c.errorGeneric);
        return;
      }
      onPublished?.(res.params);
      onDone?.(mode);
      setNotice(
        mode === "now"
          ? c.doneNow
          : c.doneSchedule(formatPlanLabel(res.scheduledFor ?? scheduledIso!, locale)),
      );
    } catch {
      setError(c.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const chips = [
    { id: "today", label: c.today, day: mskDayOffset(nowMs, 0) },
    { id: "tomorrow", label: c.tomorrow, day: mskDayOffset(nowMs, 1) },
    { id: "in2", label: c.in2, day: mskDayOffset(nowMs, 2) },
  ];

  const canPublish = hasKey && accounts.some((a) => a.covered);

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[480px] overflow-y-auto rounded-2xl border border-border bg-background p-5 text-foreground"
        data-testid="carousel-publish-dialog"
      >
        {onBack ? (
          <button type="button" disabled={busy} onClick={onBack} className="w-fit cursor-pointer text-[13px] text-muted-foreground hover:text-foreground disabled:opacity-50">
            {locale.startsWith("en") ? "← Back" : "← Назад"}
          </button>
        ) : null}
        <DialogTitle className="text-[18px] font-semibold text-foreground">{c.title}</DialogTitle>
        <DialogDescription className="mt-1 text-[13px] text-muted-foreground">
          {c.subtitle(Math.min(doc.slides.length, CAROUSEL_MAX_PUBLISH_SLIDES), aspect)}
        </DialogDescription>

        {doc.slides.length > CAROUSEL_MAX_PUBLISH_SLIDES ? (
          <p className="mt-2 rounded-xl border border-border bg-muted px-3 py-2 text-[12px] text-muted-foreground">
            {c.limitNote(CAROUSEL_MAX_PUBLISH_SLIDES)}
          </p>
        ) : null}

        {meta.status !== "none" ? (
          <div
            className="mt-3 rounded-xl border border-border bg-card p-3"
            data-testid="carousel-publish-status-box"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 text-[13px] font-semibold text-foreground">
                {c.statusPrefix} {carouselPublishStatusLabel(meta.status, locale)}
                {meta.scheduledFor && meta.status === "scheduled"
                  ? ` · ${formatPlanLabel(meta.scheduledFor, locale)}`
                  : ""}
              </div>
              {meta.zernioPostId ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleRefreshStatus()}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-muted px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-[var(--pill)] disabled:opacity-50"
                  data-testid="carousel-publish-refresh"
                >
                  <RefreshCw className={cn("size-3", syncing && "animate-spin")} aria-hidden="true" />
                  {c.refreshStatus}
                </button>
              ) : null}
            </div>
            {meta.publications.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {meta.publications.map((pub) => (
                  <li
                    key={`${pub.platform}-${pub.accountId}`}
                    className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground"
                  >
                    <span className="truncate">
                      {networkDisplayName(pub.platform)}
                      {pub.username ? ` · @${pub.username}` : ""} - {carouselPublishStatusLabel(pub.status, locale)}
                    </span>
                    {pub.platformPostUrl ? (
                      <a
                        href={pub.platformPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-foreground underline underline-offset-2"
                      >
                        {c.openPost}
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {meta.error ? (
              <p className="mt-2 flex items-start gap-1.5 text-[12px] text-muted-foreground">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
                <span>{meta.error}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4">
          <p className="text-[13px] font-semibold text-foreground">{c.accountsLabel}</p>
          {loadingAccounts ? (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-[13px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{c.loadingAccounts}</span>
            </div>
          ) : !canPublish ? (
            <div
              className="mt-2 rounded-xl border border-border bg-card p-3.5"
              data-testid="carousel-publish-no-accounts"
            >
              <p className="text-[14px] font-semibold text-foreground">{c.noAccountsTitle}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{c.noAccountsText}</p>
              <button
                type="button"
                onClick={handleOpenModules}
                className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                data-testid="carousel-publish-open-modules"
              >
                <Settings2 className="size-3.5" aria-hidden="true" />
                {c.openModules}
              </button>
              {onPlanWithoutAccounts ? (
                <button type="button" onClick={onPlanWithoutAccounts} className="ml-2 mt-3 inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground">
                  {locale.startsWith("en") ? "Add to plan" : "Поставить в план"}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2" data-testid="carousel-publish-accounts">
              {accounts.map((acc) => {
                const selected = selectedIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={!acc.covered || busy}
                    onClick={() => toggleAccount(acc.id)}
                    data-testid={`carousel-publish-account-${acc.platform}`}
                    className={cn(
                      "inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      selected
                        ? "border-foreground bg-[var(--pill)] text-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {selected ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                    <span className="truncate">
                      {networkDisplayName(acc.platform)}
                      {acc.username ? ` · @${acc.username}` : ""}
                      {!acc.covered ? ` (${c.accountLocked})` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {canPublish ? (
          <>
            <div className="mt-4">
              <label className="block text-[13px] font-semibold text-foreground">
                {c.captionLabel}
                <textarea
                  rows={3}
                  maxLength={2200}
                  disabled={busy}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={c.captionPlaceholder}
                  data-testid="carousel-publish-caption"
                  className="mt-1.5 w-full rounded-xl border border-input bg-card px-3 py-2 text-[14px] font-normal text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/40"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "now"}
                disabled={busy}
                onClick={() => {
                  setMode("now");
                  setError(null);
                }}
                data-testid="carousel-publish-mode-now"
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-[13px] font-semibold transition-colors",
                  mode === "now"
                    ? "border-foreground bg-[var(--pill)] text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                <Send className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{c.modeNow}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "schedule"}
                disabled={busy}
                onClick={() => {
                  setMode("schedule");
                  setError(null);
                }}
                data-testid="carousel-publish-mode-schedule"
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-[13px] font-semibold transition-colors",
                  mode === "schedule"
                    ? "border-foreground bg-[var(--pill)] text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{c.modeSchedule}</span>
              </button>
            </div>

            {mode === "schedule" ? (
              <div className="mt-3 rounded-xl border border-border bg-card p-3" data-testid="carousel-publish-schedule-box">
                <div className="flex flex-wrap gap-1.5">
                  {chips.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={busy}
                      onClick={() => setDate(ch.day)}
                      className={cn(
                        "h-8 cursor-pointer rounded-full px-3 text-[12px] font-semibold transition-colors",
                        date === ch.day
                          ? "bg-[var(--pill)] text-foreground"
                          : "border border-border bg-background text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                    {c.date}
                    <input
                      type="date"
                      disabled={busy}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      data-testid="carousel-publish-date"
                      className="h-10 rounded-xl border border-input bg-background px-3 text-[13px] text-foreground"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                    {c.time}
                    <input
                      type="time"
                      disabled={busy}
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      data-testid="carousel-publish-time"
                      className="h-10 rounded-xl border border-input bg-background px-3 text-[13px] text-foreground"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {error ? (
          <p className="mt-3 rounded-xl border border-border bg-muted px-3 py-2 text-[13px] text-foreground" data-testid="carousel-publish-error">
            {error}
          </p>
        ) : null}

        {notice ? (
          <p className="mt-3 rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[13px] font-medium text-foreground" data-testid="carousel-publish-notice">
            {notice}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            {c.cancel}
          </button>
          {canPublish ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSubmit()}
              data-testid="carousel-publish-submit"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{mode === "now" ? c.busyNow : c.busySchedule}</span>
                </>
              ) : mode === "now" ? (
                <>
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>{c.submitNow}</span>
                </>
              ) : (
                <>
                  <CalendarClock className="size-3.5" aria-hidden="true" />
                  <span>{c.submitSchedule}</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
