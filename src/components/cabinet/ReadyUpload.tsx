import { useEffect, useState, useRef } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  defaultPublishTargets,
  type ConnectedNetworks,
  type PublishNetwork,
} from "@/lib/publish-targets";
import {
  discardReadyUpload,
  finishReadyUpload,
  importReady,
  prepareReadyUpload,
} from "@/lib/ready-upload.functions";
import { createVideoUpload, isAbortedUpload } from "@/lib/resumable-upload";
import { getInstagramReelsMode } from "@/lib/instagram-trial.functions";
import { DEFAULT_REELS_SETTING, type TrialGraduation } from "@/lib/instagram-trial";
import { useServerFn } from "@tanstack/react-start";
import {
  formatMb,
  readyDate,
  readyDirectMax,
  readyLimit,
  readyLimitMb,
  validPlanDate,
} from "@/lib/ready-upload";
import { usePublishAccess } from "./publish-access-context";
import type { SocialAccountItem } from "@/lib/social-accounts";
import {
  hasAccountTimeConflict,
  platformAccount,
  type BusySlot,
  type SlotAccount,
} from "@/lib/account-time-conflict";

type Props = {
  day: string;
  today: string;
  slots: readonly string[];
  /** Прежний список занятых времён: каждое считается общим слотом (занято для всех аккаунтов). */
  busyTimes?: string[];
  /** Занятые времена с аккаунтами роликов (1.671): одно время свободно для другого аккаунта. */
  busySlots?: BusySlot[];
  connected: ConnectedNetworks;
  en: boolean;
  publish: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    /** Конкретные аккаунты, если выбраны отдельные профили. */
    accountIds?: string[];
    mode: "schedule";
    /** Режим выхода в Instagram для этого ролика: «Пробный» или «В ленту». */
    reels?: { mode: "trial" | "feed"; graduation: TrialGraduation };
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Открыть окно из «+ Добавить». */
  openRequest?: number;
  hideTrigger?: boolean;
};
export function ReadyUpload({
  day,
  today,
  slots,
  busyTimes,
  busySlots,
  connected,
  en,
  publish,
  openRequest = 0,
  hideTrigger = false,
}: Props) {
  const tr = (ru: string, eng: string) => (en ? eng : ru);
  // Все активные подключённые аккаунты Instagram и TikTok (social_accounts), а не только основной из profiles.
  const access = usePublishAccess();
  const allAccounts = access.socialAccounts ?? [];
  const accountChoices: SocialAccountItem[] = allAccounts.filter(
    (acc) =>
      (acc.platform === "instagram" || acc.platform === "tiktok") &&
      Boolean(connected[acc.platform] ?? true),
  );
  const names = defaultPublishTargets(connected).filter(
    (n) => n === "facebook" || !accountChoices.some((acc) => acc.platform === n),
  );
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null),
    [caption, setCaption] = useState("");
  const [date, setDate] = useState(day),
    [slot, setSlot] = useState("");
  // Своё время (1.668): дополнительный ролик на день, где стандартные слоты уже заняты.
  const [customTime, setCustomTime] = useState("");
  const [targets, setTargets] = useState<PublishNetwork[]>([]);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  // Прямая загрузка большого MP4 (XR-MEDIA-016): прогресс и данные файла до отправки.
  const [progress, setProgress] = useState<number | null>(null);
  const [fileInfo, setFileInfo] = useState<{
    duration: number;
    width: number;
    height: number;
  } | null>(null);
  // Режим Reels в Instagram для этого ролика: по умолчанию - режим аккаунта.
  const readReelsMode = useServerFn(getInstagramReelsMode);
  const [reelsMode, setReelsMode] = useState<"trial" | "feed">(
    DEFAULT_REELS_SETTING.mode === "feed" ? "feed" : "trial",
  );
  const [graduation, setGraduation] = useState<TrialGraduation>(DEFAULT_REELS_SETTING.graduation);
  // «Сохранить оригинальный звук» загруженного MP4: включён по умолчанию, трендовая музыка не подставляется.
  const [originalSound, setOriginalSound] = useState(true);
  const instagramPicked =
    targets.includes("instagram") ||
    accountChoices.some((acc) => acc.platform === "instagram" && accountIds.includes(acc.id));
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void readReelsMode()
      .then((res) => {
        if (cancelled) return;
        setReelsMode(res.setting.mode === "feed" ? "feed" : "trial");
        setGraduation(res.setting.graduation);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const lock = useRef(false);
  // Выбранные целевые аккаунты: конкретные профили + сети без отдельного профиля (основной аккаунт сети).
  const selectedAccounts: SlotAccount[] = [
    ...accountChoices
      .filter((acc) => accountIds.includes(acc.id))
      .map((acc) => ({ id: acc.id, platform: acc.platform })),
    ...targets
      .filter(
        (n) => !accountChoices.some((acc) => acc.platform === n && accountIds.includes(acc.id)),
      )
      .map((n) => platformAccount(n)),
  ];
  const busySlotList: BusySlot[] =
    busySlots ?? (busyTimes ?? []).map((at) => ({ at, accounts: null }));
  const takenFor = (d: string, t: string) =>
    hasAccountTimeConflict({
      at: readyDate(d, t),
      accounts: selectedAccounts.length ? selectedAccounts : null,
      busy: busySlotList,
    });
  const free = (d: string, t: string) =>
    !!d && !!t && validPlanDate(readyDate(d, t)) && !takenFor(d, t);
  const time = customTime || slot;
  const timeTaken = !!date && !!time && takenFor(date, time);
  const timeOk = !!date && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && free(date, time);
  function changeDate(d: string) {
    setDate(d);
    setSlot(slots.find((t) => free(d, t)) || "");
  }
  const label = tr("Загрузить свой ролик", "Upload your video");
  async function submit() {
    if (
      !file ||
      lock.current ||
      (!targets.length && !accountIds.length) ||
      !caption.trim() ||
      !timeOk
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let saved:
        Awaited<ReturnType<typeof finishReadyUpload>> | Awaited<ReturnType<typeof importReady>>;
      if (file.size <= readyDirectMax) {
        // Небольшой файл: прежний путь через сервер, без изменений.
        const form = new FormData();
        form.set("video", file);
        form.set("caption", caption.trim());
        form.set("at", readyDate(date, time));
        if (instagramPicked) form.set("reelsMode", reelsMode);
        if (accountIds.length) form.set("accountIds", accountIds.join(","));
        if (targets.length) form.set("platforms", targets.join(","));
        form.set("originalSound", originalSound ? "true" : "false");
        saved = await importReady({ data: form });
      } else {
        // Большой файл уходит напрямую в хранилище, частями и с докачкой, без прохода через сервер сайта.
        const prep = await prepareReadyUpload({
          data: { size: file.size, type: file.type, name: file.name },
        });
        if (!("uploadId" in prep) || !prep.bucket || !prep.path) {
          setError(
            prep.error === "subscription"
              ? tr("Для публикации нужна активная подписка.", "Active subscription required.")
              : prep.error === "too_large"
                ? tr(
                    `Файл больше ${readyLimitMb} МБ. Выбери MP4 до ${readyLimitMb} МБ.`,
                    `File is over ${readyLimitMb} MB.`,
                  )
                : tr("Нужен файл MP4 (H.264).", "An MP4 (H.264) file is required."),
          );
          return;
        }
        setProgress(0);
        const upload = createVideoUpload({
          bucket: prep.bucket,
          path: prep.path,
          file,
          contentType: "video/mp4",
          onProgress: (loaded, total) =>
            setProgress(total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0),
        });
        try {
          await upload.start();
        } catch (e) {
          void discardReadyUpload({ data: { uploadId: prep.uploadId } }).catch(() => undefined);
          setError(
            isAbortedUpload(e)
              ? tr("Загрузка отменена.", "Upload cancelled.")
              : tr(
                  "Не удалось загрузить видео. Проверь интернет и попробуй ещё раз.",
                  "Could not upload the video.",
                ),
          );
          return;
        }
        setProgress(100);
        saved = await finishReadyUpload({
          data: {
            uploadId: prep.uploadId,
            caption: caption.trim(),
            at: readyDate(date, time),
            ...(instagramPicked ? { reelsMode } : {}),
            ...(accountIds.length ? { accountIds } : {}),
            ...(targets.length
              ? { platforms: targets as ("instagram" | "tiktok" | "facebook")[] }
              : {}),
            originalSound,
          },
        });
      }

      if (!("id" in saved) || !saved.id) {
        setError(
          saved.error === "busy"
            ? tr(
                "Это время уже занято другим роликом на этом аккаунте. Выбери другое время.",
                "This time is already taken by another video on this account. Choose another time.",
              )
            : saved.error === "subscription"
              ? tr("Для публикации нужна активная подписка.", "Active subscription required.")
              : saved.error === "too_large"
                ? tr(
                    `Файл больше ${readyLimitMb} МБ. Выбери MP4 до ${readyLimitMb} МБ.`,
                    `File is over ${readyLimitMb} MB.`,
                  )
                : saved.error === "video"
                  ? tr("Проверь видео. Нужен MP4 с кодеком H.264.", "Choose an H.264 MP4.")
                  : tr(
                      "Не удалось сохранить ролик. Проверь файл и время.",
                      "Could not save. Check the file and time.",
                    ),
        );
        return;
      }
      const picked = accountChoices.filter((acc) => accountIds.includes(acc.id));
      const platforms = [
        ...new Set<PublishNetwork>([...targets, ...picked.map((acc) => acc.platform)]),
      ];
      const result = await publish({
        id: saved.id,
        batchId: saved.batchId,
        platforms,
        ...(accountChoices.length ? { accountIds: picked.map((acc) => acc.id) } : {}),
        mode: "schedule",
        ...(instagramPicked ? { reels: { mode: reelsMode, graduation } } : {}),
      });
      if (result.ok) toast.success(tr("Ролик добавлен в медиаплан", "Video added to your plan"));
      else
        toast.error(
          tr(
            "Видео сохранено. Проверь статус публикации в медиаплане.",
            "Video saved. Check publishing status in the calendar.",
          ),
        );
      setFile(null);
      setCaption("");
      setOpen(false);
      if (!result.ok) window.location.reload();
    } catch {
      setError(
        tr(
          "Не удалось подтвердить загрузку. Проверь медиаплан перед повтором.",
          "Check the calendar before trying again.",
        ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
      setProgress(null);
    }
  }
  function openUpload() {
    setFile(null);
    setCaption("");
    setTargets(names);
    setAccountIds(accountChoices.map((acc) => acc.id));
    changeDate(day < today ? today : day);
    setCustomTime("");
    setError("");
    setOpen(true);
  }
  const handledRequest = useRef(0);
  useEffect(() => {
    if (!openRequest || handledRequest.current === openRequest) return;
    handledRequest.current = openRequest;
    openUpload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);
  const field =
    "block mt-1 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base";
  return (
    <div className={hideTrigger ? "contents" : "mt-4"}>
      {hideTrigger ? null : (
        <Button variant="outline" className="rounded-full" onClick={openUpload}>
          <Upload className="size-4" />
          {label}
        </Button>
      )}
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {tr(
              `MP4 до ${readyLimitMb} МБ, H.264. Видео и звук останутся без изменений.`,
              `H.264 MP4 up to ${readyLimitMb} MB. Original video and audio.`,
            )}
          </DialogDescription>
          <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
            <input
              aria-label="MP4"
              className="block w-full file:mr-3 file:rounded-full file:bg-muted file:px-4 file:py-2 file:text-foreground"
              type="file"
              accept="video/mp4,.mp4"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setFile(null);
                setError("");
                if (!f) return;
                setFileInfo(null);
                const isMp4 = f.type === "video/mp4" || (!f.type && /\.mp4$/i.test(f.name));
                if (!isMp4) {
                  setError(
                    tr(
                      "Этот формат не подходит. Выбери видео MP4 (H.264).",
                      "Unsupported format. Choose an MP4 (H.264) video.",
                    ),
                  );
                  return;
                }
                if (f.size > readyLimit) {
                  setError(
                    tr(
                      `Файл весит ${formatMb(f.size)} МБ - это больше лимита ${readyLimitMb} МБ. Выбери MP4 до ${readyLimitMb} МБ.`,
                      `File is ${formatMb(f.size)} MB, over the ${readyLimitMb} MB limit.`,
                    ),
                  );
                  return;
                }
                if (f.size < 64) {
                  setError(
                    tr(
                      "Файл пустой или повреждён. Выбери другой MP4.",
                      "The file is empty or damaged.",
                    ),
                  );
                  return;
                }
                setFile(f);
                const url = URL.createObjectURL(f);
                const probe = document.createElement("video");
                probe.preload = "metadata";
                probe.onloadedmetadata = () => {
                  setFileInfo({
                    duration: probe.duration,
                    width: probe.videoWidth,
                    height: probe.videoHeight,
                  });
                  URL.revokeObjectURL(url);
                };
                probe.onerror = () => URL.revokeObjectURL(url);
                probe.src = url;
              }}
            />
            {file && (
              <p
                className="text-[12px] leading-snug text-muted-foreground"
                data-testid="ready-upload-file-info"
              >
                {tr("Выбран файл", "Selected file")}: {formatMb(file.size)} {tr("МБ", "MB")}
                {fileInfo && fileInfo.width > 0 ? ` · ${fileInfo.width}×${fileInfo.height}` : ""}
                {fileInfo && Number.isFinite(fileInfo.duration)
                  ? ` · ${Math.round(fileInfo.duration)} ${tr("с", "s")}`
                  : ""}
                {` · ${tr("лимит", "limit")} ${readyLimitMb} ${tr("МБ", "MB")}`}
              </p>
            )}
            {progress !== null && (
              <div className="space-y-1" data-testid="ready-upload-progress">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-foreground transition-[width]"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-[12px] text-muted-foreground">
                  {progress < 100
                    ? tr(`Загружаю видео: ${progress}%`, `Uploading video: ${progress}%`)
                    : tr("Видео загружено, сохраняю…", "Video uploaded, saving…")}
                </p>
              </div>
            )}
            <label className="block">
              {tr("Описание", "Caption")}
              <textarea
                className={field}
                rows={4}
                maxLength={2200}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
              />
            </label>
            <label className="block">
              {tr("Дата по Москве", "Date in Moscow")}
              <input
                type="date"
                className={field}
                min={today}
                value={date}
                onChange={(e) => changeDate(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {slots.map((t) => (
                <Button
                  key={t}
                  aria-pressed={t === slot}
                  disabled={!free(date, t)}
                  variant={t === slot ? "default" : "outline"}
                  onClick={() => {
                    setSlot(t);
                    setCustomTime("");
                  }}
                >
                  {t}
                </Button>
              ))}
            </div>
            <label className="block" data-testid="ready-upload-custom-time">
              {tr("Своё время по Москве", "Custom time, Moscow")}
              <input
                type="time"
                className={field}
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                data-testid="ready-upload-custom-time-input"
              />
              <span className="mt-1 block text-[12px] leading-snug text-muted-foreground">
                {tr(
                  "Можно поставить дополнительный ролик на любое время, даже если все слоты дня заняты.",
                  "You can add an extra video at any time, even if all slots of the day are taken.",
                )}
              </span>
            </label>
            {timeTaken && (
              <p role="alert">
                {tr(
                  "Это время уже занято другим роликом на этом аккаунте. Выбери другое время.",
                  "This time is already taken by another video on this account. Choose another time.",
                )}
              </p>
            )}
            {!slot && !customTime && (
              <p>
                {tr(
                  "Нет свободного времени. Выбери другой день.",
                  "No free slots. Choose another day.",
                )}
              </p>
            )}
            {accountChoices.map((acc) => (
              <label
                key={acc.id}
                className="flex items-center gap-2 break-all"
                data-testid={`ready-upload-account-${acc.id}`}
              >
                <input
                  type="checkbox"
                  className="size-4"
                  checked={accountIds.includes(acc.id)}
                  onChange={(e) =>
                    setAccountIds(
                      e.target.checked
                        ? [...accountIds, acc.id]
                        : accountIds.filter((x) => x !== acc.id),
                    )
                  }
                />
                {
                  { instagram: "Instagram", tiktok: "TikTok" }[
                    acc.platform as "instagram" | "tiktok"
                  ]
                }{" "}
                @{acc.username.replace(/^@/, "")}
              </label>
            ))}
            {names.length ? (
              names.map((n) => (
                <label key={n} className="flex items-center gap-2 break-all">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={targets.includes(n)}
                    onChange={(e) =>
                      setTargets(
                        e.target.checked ? [...targets, n] : targets.filter((x) => x !== n),
                      )
                    }
                  />
                  {{ instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" }[n]} @
                  {connected[n]?.username.replace(/^@/, "")}
                </label>
              ))
            ) : accountChoices.length ? null : (
              <p>
                {tr("Подключи соцсеть в профиле.", "Connect a social account in your profile.")}
              </p>
            )}
            {instagramPicked && (
              <div className="min-w-0" data-testid="ready-upload-reels-mode">
                <p className="text-[13px] font-semibold leading-tight">
                  {tr("Как выложить в Instagram", "How to post on Instagram")}
                </p>
                <div
                  role="radiogroup"
                  aria-label={tr("Режим Reels в Instagram", "Instagram Reels mode")}
                  className="mt-2 grid min-w-0 grid-cols-2 gap-2"
                >
                  {(
                    [
                      [
                        "trial",
                        tr("Пробный", "Trial"),
                        tr(
                          "Сначала видят только те, кто на тебя не подписан",
                          "Shown first only to people who do not follow you",
                        ),
                      ],
                      [
                        "feed",
                        tr("В ленту", "To feed"),
                        tr(
                          "Сразу видят подписчики, ролик есть в профиле",
                          "Followers see it right away, it appears on your profile",
                        ),
                      ],
                    ] as const
                  ).map(([mode, title, hint]) => {
                    const active = reelsMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`ready-upload-reels-${mode}`}
                        onClick={() => setReelsMode(mode)}
                        className={
                          "min-w-0 cursor-pointer break-words rounded-xl border px-3 py-2 text-left transition-colors " +
                          (active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-[var(--pill)] text-foreground hover:bg-muted")
                        }
                      >
                        <span className="block text-[13px] font-semibold">{title}</span>
                        <span
                          className={
                            "mt-0.5 block text-[12px] font-normal leading-snug " +
                            (active ? "text-background/80" : "text-muted-foreground")
                          }
                        >
                          {hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="flex items-start gap-2" data-testid="ready-upload-original-sound">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={originalSound}
                onChange={(e) => setOriginalSound(e.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold leading-tight">
                  {tr("Сохранить оригинальный звук", "Keep original sound")}
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                  {originalSound
                    ? tr(
                        "Ролик выйдет со своей звуковой дорожкой, трендовая музыка не добавится.",
                        "The video keeps its own audio, no trending music is added.",
                      )
                    : tr(
                        "Музыка будет как у остальных роликов в медиаплане.",
                        "Music will be the same as for your other planned videos.",
                      )}
                </span>
              </span>
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button
              className="w-full"
              disabled={
                busy ||
                !file ||
                (!targets.length && !accountIds.length) ||
                !caption.trim() ||
                !timeOk
              }
              onClick={submit}
            >
              {busy ? tr("Загружаю…", "Uploading…") : tr("Запланировать", "Schedule")}
            </Button>
          </fieldset>
        </DialogContent>
      </Dialog>
    </div>
  );
}
