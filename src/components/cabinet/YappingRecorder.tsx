import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Download, Video, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DEFAULT_YAPPING_ASPECT,
  YAPPING_ASPECT_RATIOS,
  type YappingAspectRatio,
} from "@/lib/yapping-recording";
import { saveYappingRecording, YAPPING_RECORDING_MAX_BYTES } from "@/lib/yapping-recording-client";
import {
  useYappingRecorder,
  YAPPING_CONTINUOUS_MAX_SECONDS,
  YAPPING_RECORDING_MAX_SECONDS,
} from "@/lib/use-yapping-recorder";
import { scheduleYappingRecordingToMediaplan } from "@/lib/yapping-recording.functions";
import { formatPlanLabel } from "@/lib/mediaplan-send";
import type { YappingDraft } from "@/lib/yapping-drafts";
import {
  deleteYappingDraft,
  listYappingDrafts,
  markYappingDraftRecorded,
} from "@/lib/yapping-drafts.functions";
import SpeechReader from "./SpeechReader";
import { YappingDraftsSheet } from "./YappingDraftsSheet";

const copy = {
  ru: {
    start: "Начать запись",
    waiting: "Жду доступ к камере и микрофону…",
    stop: "Остановить и сохранить",
    finishing: "Завершаю запись…",
    recording: "Идёт запись",
    hint: "Камера и микрофон включатся по кнопке. После «Остановить и сохранить» видео попадёт в «Мой контент». До 3 минут.",
    front: "Браузер выбрал не фронтальную камеру. Выбери фронтальную и попробуй ещё раз.",
    unsupported:
      "Этот браузер не умеет записывать видео. Попробуй открыть xReels в другом браузере.",
    permission: "Нет доступа к камере и микрофону. Разреши их в браузере и попробуй снова.",
    notfound: "Камера или микрофон не найдены. Подключи их и попробуй ещё раз.",
    failed: "Не получилось записать видео. Попробуй ещё раз.",
    empty: "Запись пустая. Начни ещё раз.",
    videoLabel: "Твой записанный ролик",
    saving: "Сохраняю в «Мой контент»…",
    saved: "Видео сохранено в «Мой контент»",
    unsaved: "Видео готово. Сохрани его в «Мой контент» или скачай.",
    saveError: "Не удалось сохранить видео. Повтори сохранение или скачай ролик.",
    tooBig: "Видео слишком большое для кабинета. Его можно скачать.",
    save: "Сохранить видео",
    retry: "Повторить сохранение",
    download: "Скачать видео",
    repeat: "Записать ещё",
    open: "Открыть «Мой контент»",
    discard: "Отбросить дубль",
    formatLabel: "Формат видео",
    formatVertical: "Вертикально 9:16",
    formatHorizontal: "Горизонтально 16:9",
    drafts: "Черновики",
  },
  en: {
    start: "Start recording",
    waiting: "Waiting for camera and microphone…",
    stop: "Stop and save",
    finishing: "Finishing the recording…",
    recording: "Recording",
    hint: "Camera and microphone start when you press record. Stop and save sends your video to My Content. Up to 3 minutes.",
    front: "The browser selected a different camera. Select the front camera and try again.",
    unsupported: "This browser can't record video. Try opening xReels in another browser.",
    permission:
      "Camera and microphone access was denied. Allow both in your browser and try again.",
    notfound: "Camera or microphone not found. Connect them and try again.",
    failed: "Couldn't record a video. Try again.",
    empty: "The recording was empty. Try again.",
    videoLabel: "Your recorded video",
    saving: "Saving into My Content…",
    saved: "Saved into My Content",
    unsaved: "Your video is ready to save into My Content or download.",
    saveError: "Couldn't save your video. Retry saving or download the clip.",
    tooBig: "The video is too large for My Content. You can still download it.",
    save: "Save video",
    retry: "Retry saving",
    download: "Download video",
    repeat: "Record again",
    open: "Open My Content",
    discard: "Discard take",
    formatLabel: "Video format",
    formatVertical: "Vertical 9:16",
    formatHorizontal: "Horizontal 16:9",
    drafts: "Drafts",
  },
} as const;

type SaveState = "ready" | "saving" | "saved" | "error";

export function YappingRecorder({
  script,
  lang,
  aspect: controlledAspect,
  initialAspectRatio,
  onAspectChange,
  onBusyChange,
  disabled = false,
  onOpenContent,
  beforeSettings,
  draftId = null,
  onDraftRecorded,
  autoPublish = false,
  caption,
  continuousMode = false,
  continuousCount,
  onSaved,
  nextReelLabel,
  onNextReel,
}: {
  beforeSettings?: ReactNode;
  autoPublish?: boolean;
  caption?: string | undefined;
  continuousMode?: boolean;
  continuousCount?: number | undefined;
  onSaved?: ((recordingId: string, scheduledFor: string | null) => void) | undefined;
  nextReelLabel?: string | null | undefined;
  onNextReel?: (() => void) | undefined;
  script: string;
  lang: "ru" | "en";
  aspect?: YappingAspectRatio;
  initialAspectRatio?: YappingAspectRatio;
  onAspectChange?: (aspect: YappingAspectRatio) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  onOpenContent?: (() => void) | undefined;
  draftId?: string | null;
  onDraftRecorded?: ((draftId: string) => void) | undefined;
}) {
  const t = copy[lang];
  const [activeScript, setActiveScript] = useState(script);
  const [localAspect, setLocalAspect] = useState<YappingAspectRatio>(
    initialAspectRatio ?? DEFAULT_YAPPING_ASPECT,
  );
  const aspect = controlledAspect ?? localAspect;
  const setAspect = useCallback(
    (next: YappingAspectRatio) => {
      if (controlledAspect === undefined) setLocalAspect(next);
      onAspectChange?.(next);
    },
    [controlledAspect, onAspectChange],
  );

  const [activeDraftId, setActiveDraftId] = useState<string | null>(draftId);
  const [drafts, setDrafts] = useState<YappingDraft[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(draftId);

  const [recording, setRecording] = useState<Blob | null>(null);
  const [recordedAspect, setRecordedAspect] = useState<YappingAspectRatio>(aspect);
  const [saveState, setSaveState] = useState<SaveState>("ready");
  const [scheduledFor, setScheduledFor] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const saving = useRef(false);

  useEffect(() => {
    setActiveScript(script);
  }, [script]);

  useEffect(() => {
    if (initialAspectRatio && controlledAspect === undefined) {
      setLocalAspect(initialAspectRatio);
    }
  }, [initialAspectRatio, controlledAspect]);

  useEffect(() => {
    setActiveDraftId(draftId);
    if (draftId) setSelectedDraftId(draftId);
  }, [draftId]);

  const refreshDrafts = useCallback(async () => {
    setDraftsLoading(true);
    try {
      const items = await listYappingDrafts();
      if (Array.isArray(items)) {
        setDrafts(items);
        setSelectedDraftId((prev) => prev ?? items[0]?.id ?? null);
      }
    } catch {
      /* Drafts list is optional in isolated tests or unauthenticated views. */
    } finally {
      setDraftsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);

  const save = useCallback(
    async (blob: Blob, targetAspect: YappingAspectRatio) => {
      if (saving.current || blob.size > YAPPING_RECORDING_MAX_BYTES) return;
      saving.current = true;
      setSaveState("saving");
      try {
        const saved = await saveYappingRecording(blob, { aspect: targetAspect });
        setSaveState("saved");
        let slot: string | null = null;
        if (autoPublish && saved?.id) {
          try {
            const sched = await scheduleYappingRecordingToMediaplan({
              data: { id: saved.id, ...(caption ? { caption } : {}) },
            });
            if (sched.ok) {
              slot = sched.scheduledFor;
              setScheduledFor(slot);
            }
          } catch {
            /* Do not fail video save if auto-scheduling fails. */
          }
        }
        if (saved?.id) onSaved?.(saved.id, slot);
        if (activeDraftId) {
          try {
            const updated = await markYappingDraftRecorded({ data: { id: activeDraftId } });
            setDrafts((prev) =>
              prev.map((d) =>
                d.id === activeDraftId ? { ...d, status: updated?.status ?? "recorded" } : d,
              ),
            );
            onDraftRecorded?.(activeDraftId);
          } catch {
            /* Do not fail video save if marking draft recorded fails. */
          }
        }
      } catch {
        setSaveState("error");
      } finally {
        saving.current = false;
      }
    },
    [activeDraftId, onDraftRecorded, autoPublish, caption, onSaved],
  );

  const maxSeconds = continuousMode
    ? YAPPING_CONTINUOUS_MAX_SECONDS
    : YAPPING_RECORDING_MAX_SECONDS;
  const capture = useYappingRecorder(
    (blob, autoSave) => {
      const takenAspect = aspect;
      setRecordedAspect(takenAspect);
      setRecording(blob);
      setSaveState("ready");
      setScheduledFor(null);
      if (autoSave) void save(blob, takenAspect);
    },
    aspect,
    maxSeconds,
  );
  const active = capture.phase === "recording";
  const waiting = capture.phase === "permission" || capture.phase === "starting";
  const finishing = capture.phase === "finishing";
  const unsaved = Boolean(recording && saveState !== "saved");
  useEffect(() => {
    onBusyChange?.(active || waiting || finishing || unsaved);
  }, [active, waiting, finishing, unsaved, onBusyChange]);
  useEffect(() => {
    if (!recording) return;
    const localUrl = URL.createObjectURL(recording);
    setUrl(localUrl);
    return () => URL.revokeObjectURL(localUrl);
  }, [recording]);
  const dismiss = () => {
    setRecording(null);
    setSaveState("ready");
    setUrl("");
  };

  const handleDeleteDraft = async (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    if (activeDraftId === id) setActiveDraftId(null);
    if (selectedDraftId === id) setSelectedDraftId(null);
    try {
      await deleteYappingDraft({ data: { id } });
    } catch {
      void refreshDrafts();
    }
  };

  const handleOpenDraft = (draft: YappingDraft) => {
    setActiveScript(draft.scriptText);
    setAspect(draft.aspectRatio);
    setActiveDraftId(draft.id);
    setSelectedDraftId(draft.id);
    setDraftsOpen(false);
  };

  if (recording) {
    const oversized = recording.size > YAPPING_RECORDING_MAX_BYTES;
    const status = oversized
      ? t.tooBig
      : saveState === "saving"
        ? t.saving
        : saveState === "saved"
          ? t.saved
          : saveState === "error"
            ? t.saveError
            : t.unsaved;
    return (
      <section
        className="grid min-w-0 gap-4 rounded-[22px] border border-border bg-card p-4 sm:p-6"
        aria-label={t.videoLabel}
      >
        <div className="space-y-1">
          <p role="status" className="flex items-center gap-2 text-sm font-semibold">
            {saveState === "saved" && <Check className="size-4" aria-hidden="true" />}
            {status}
          </p>
          {saveState === "saved" && scheduledFor && (
            <p className="text-xs text-muted-foreground" data-testid="yapping-autoscheduled-note">
              {lang === "en"
                ? `Auto-publish scheduled: ${formatPlanLabel(scheduledFor, "en-US")} (MSK)`
                : `Поставлено в автопубликацию: ${formatPlanLabel(scheduledFor, "ru-RU")} (МСК)`}
            </p>
          )}
        </div>
        {url && (
          <video
            src={url}
            controls
            playsInline
            preload="auto"
            data-testid="yapping-recorded-preview"
            data-aspect={recordedAspect}
            className={
              recordedAspect === "16:9"
                ? "mx-auto aspect-video max-h-[58dvh] w-full max-w-full rounded-2xl bg-[#151515] object-contain"
                : "mx-auto aspect-[9/16] max-h-[58dvh] max-w-[360px] rounded-2xl bg-[#151515] object-contain"
            }
            aria-label={t.videoLabel}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {saveState === "saved" && onNextReel && nextReelLabel && (
            <Button
              type="button"
              onClick={() => {
                dismiss();
                onNextReel();
              }}
              data-testid="yapping-next-reel"
              className="rounded-full bg-foreground text-background hover:opacity-90"
            >
              {nextReelLabel}
            </Button>
          )}
          {saveState === "saved" && (
            <Button
              asChild
              variant={onNextReel && nextReelLabel ? "outline" : "default"}
              className="rounded-full"
            >
              <a
                href="/cabinet?section=content"
                onClick={(event) => {
                  if (
                    !onOpenContent ||
                    event.button ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  onOpenContent();
                }}
              >
                {t.open}
              </a>
            </Button>
          )}
          {!oversized && saveState !== "saved" && saveState !== "saving" && (
            <Button
              type="button"
              onClick={() => void save(recording, recordedAspect)}
              className="rounded-full"
            >
              {saveState === "error" ? t.retry : t.save}
            </Button>
          )}
          {url && (
            <Button asChild variant="outline" className="rounded-full">
              <a
                href={url}
                download={
                  recording.type === "video/mp4" ? "xreels-yapping.mp4" : "xreels-yapping.webm"
                }
              >
                <Download className="size-4" aria-hidden="true" />
                {t.download}
              </a>
            </Button>
          )}
          {saveState !== "saving" && (
            <Button type="button" variant="ghost" onClick={dismiss} className="rounded-full">
              {saveState === "saved" ? t.repeat : t.discard}
            </Button>
          )}
        </div>
      </section>
    );
  }

  const clock = `${Math.floor(capture.seconds / 60)}:${String(capture.seconds % 60).padStart(2, "0")}`;
  const formatLocked = active || waiting || finishing;

  return (
    <div className="min-w-0 space-y-3">
      <SpeechReader
        script={activeScript}
        lang={lang}
        aspect={aspect}
        cameraEnabled={false}
        beforeSettings={
          <>
            <div
              className="flex flex-wrap items-center justify-between gap-2"
              data-testid="teleprompter-top-bar"
            >
              <div
                role="radiogroup"
                aria-label={t.formatLabel}
                data-testid="yapping-aspect-switcher"
                className="flex flex-wrap items-center gap-1.5"
              >
                {YAPPING_ASPECT_RATIOS.map((ratio) => {
                  const selected = aspect === ratio;
                  const label = ratio === "16:9" ? t.formatHorizontal : t.formatVertical;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={formatLocked}
                      data-testid={ratio === "16:9" ? "yapping-aspect-16-9" : "yapping-aspect-9-16"}
                      onClick={() => setAspect(ratio)}
                      className={
                        selected
                          ? "inline-flex h-8 cursor-pointer items-center whitespace-nowrap rounded-full border border-foreground bg-foreground px-3 text-xs font-semibold text-background transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                          : "inline-flex h-8 cursor-pointer items-center whitespace-nowrap rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="teleprompter-drafts-btn"
                aria-expanded={draftsOpen}
                onClick={() => {
                  const next = !draftsOpen;
                  setDraftsOpen(next);
                  if (next) void refreshDrafts();
                }}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  draftsOpen
                    ? "border-foreground/50 bg-[var(--pill)] text-foreground"
                    : "border-border bg-card text-foreground hover:border-foreground/30",
                )}
              >
                <span>
                  {t.drafts} ({drafts.length})
                </span>
              </button>
            </div>

            {draftsOpen && (
              <YappingDraftsSheet
                lang={lang}
                drafts={drafts}
                selectedId={selectedDraftId}
                loading={draftsLoading}
                onSelect={(draft) => setSelectedDraftId(draft.id)}
                onOpenSelected={handleOpenDraft}
                onDelete={(id) => void handleDeleteDraft(id)}
                onClose={() => setDraftsOpen(false)}
              />
            )}
            {continuousMode && (
              <div
                data-testid="yapping-continuous-banner"
                className="rounded-xl border border-border bg-muted px-3.5 py-2.5 text-xs text-foreground"
              >
                <p className="font-semibold">
                  {lang === "en"
                    ? `Continuous teleprompter (${continuousCount ?? ""} scripts in one take)`
                    : `Непрерывная запись одним дублем${continuousCount ? ` (${continuousCount} сценариев)` : ""}`}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {lang === "en"
                    ? "Read straight through without stopping - slips and pauses are fine, just repeat the line and keep going."
                    : "Читай подряд без остановки - оговорки и паузы не страшны, просто повтори фразу и иди дальше."}
                </p>
              </div>
            )}
            {beforeSettings}
          </>
        }
        recording={{
          active,
          stream: capture.stream,
          controls: (
            <div className="grid gap-2">
              {active && (
                <p className="flex items-center justify-center gap-2 text-sm font-semibold tabular-nums">
                  <span className="size-2.5 rounded-full bg-red-500" aria-hidden="true" />
                  <span role="status">{t.recording}</span>
                  <span>
                    · {clock} / {Math.round(maxSeconds / 60)}:00
                  </span>
                </p>
              )}
              <Button
                type="button"
                className="h-12 w-full rounded-full bg-peach font-semibold text-peach-foreground hover:bg-peach hover:brightness-105"
                disabled={(!active && disabled) || waiting || finishing}
                onClick={() => (active ? capture.stop(true) : void capture.start())}
              >
                {active ? (
                  <Square className="size-4" aria-hidden="true" />
                ) : (
                  <Video className="size-4" aria-hidden="true" />
                )}
                {active ? t.stop : waiting ? t.waiting : finishing ? t.finishing : t.start}
              </Button>
              {capture.error && (
                <p role="status" className="text-sm text-destructive">
                  {t[capture.error]}
                </p>
              )}
              {!active && !waiting && !finishing && (
                <p className="text-xs text-muted-foreground">{t.hint}</p>
              )}
            </div>
          ),
        }}
      />
    </div>
  );
}
