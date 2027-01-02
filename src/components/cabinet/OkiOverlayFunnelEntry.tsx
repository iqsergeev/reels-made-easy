import { useCallback, useEffect, useRef, useState } from "react";
import { OverlayThumb } from "./OverlayThumb";
import { useServerFn } from "@tanstack/react-start";
import { Check, Film, FolderOpen, LoaderCircle, Upload, X } from "lucide-react";
import {
  confirmOverlayUpload,
  deleteOverlay,
  getOverlayUpsellStatus,
  importChatAttachmentAsOverlay,
  importGeneratedVideoAsOverlay,
  listGeneratedVideosForOverlay,
  listOverlays,
  uploadOverlay,
  type GeneratedVideoForOverlay,
} from "@/lib/overlays.functions";
import type { OverlayUpsellStatus, UserOverlayItem } from "@/lib/overlays.server";
import {
  buildVideoPreviewSrc,
  extractOverlayVideoMeta,
  isOverlayPhotoMime,
  OVERLAY_ACCEPT,
  formatOverlayUploadProgress,
  resolveOverlayMime,
  uploadFileWithProgress,
  validateOverlayFileBeforeUpload,
  type OverlayUploadProgress,
} from "@/lib/overlay-upload-client";
import { registerOverlayInbox } from "@/lib/overlay-funnel-inbox";
import { requestOpenPlan } from "@/lib/plan-limit";
import type { HookMode } from "@/lib/podlozhka-project";
import { defaultTextLength, type OverlayTextLength } from "@/lib/overlay-source-copy";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { OkiPodlozhkaFlow, type PodlozhkaApi, type PodlozhkaFlowSnapshot, type PodlozhkaVideo, type SimpleDelivery } from "./OkiPodlozhkaFlow";

export const OVERLAY_REF_PREFIX = "overlay://";

export type OverlayFunnelApi = {
  list: () => Promise<{ ok: true; items: UserOverlayItem[] }>;
  status: () => Promise<{ ok: true; status: OverlayUpsellStatus }>;
  uploadInit: (d: { fileName: string; size: number; mime: string }) => Promise<
    | { ok: true; overlayId: string; filePath: string; uploadUrl: string; token: string }
    | { ok: false; error: string; limitReached?: boolean }
  >;
  uploadFile: (uploadUrl: string, file: File, onProgress?: (percent: number) => void) => Promise<boolean>;
  confirm: (d: { overlayId: string; duration?: number | null; previewDataUrl?: string | null }) => Promise<
    { ok: true; overlay: UserOverlayItem } | { ok: false; error: string }
  >;
  cleanup?: (d: { overlayId: string }) => Promise<unknown>;
  listGeneratedVideos?: () => Promise<{ ok: true; items: GeneratedVideoForOverlay[] }>;
  importFromContent?: (d: { contentId: string }) => Promise<
    | { ok: true; overlay: UserOverlayItem }
    | { ok: false; error: string; limitReached?: boolean }
  >;
};

function useDefaultOverlayFunnelApi(): OverlayFunnelApi {
  const listFn = useServerFn(listOverlays);
  const statusFn = useServerFn(getOverlayUpsellStatus);
  const uploadFn = useServerFn(uploadOverlay);
  const confirmFn = useServerFn(confirmOverlayUpload);
  const deleteFn = useServerFn(deleteOverlay);
  const listGenFn = useServerFn(listGeneratedVideosForOverlay);
  const importGenFn = useServerFn(importGeneratedVideoAsOverlay);
  return {
    list: () => listFn(),
    status: () => statusFn(),
    uploadInit: (data) => uploadFn({ data }),
    uploadFile: async (uploadUrl, file, onProgress) => {
      const res = await uploadFileWithProgress(uploadUrl, file, { onProgress });
      return res.ok;
    },
    confirm: (data) => confirmFn({ data }),
    cleanup: (data) => deleteFn({ data }),
    listGeneratedVideos: () => listGenFn(),
    importFromContent: (data) => importGenFn({ data }),
  };
}

function formatDuration(sec: number | null, en = false): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "";
  return `${sec.toFixed(1).replace(/\.0$/, "")} ${en ? "sec" : "сек"}`;
}

/**
 * Встроенная 4-шаговая воронка «Видео с подложкой» строго внутри чата OKI:
 * Шаг 1 - загрузка / выбор подложек (до 5 в демо-доступе, без лимита хранения в подписке).
 * Шаг 2 - выбор типа текста («Простой» или «Сценарный»).
 * Шаг 3-4 - генерация комплекта на каждую подложку, «Создать видео», готовый ролик и апселл.
 */
const SIMPLE_DELIVERY_OPTIONS: { id: SimpleDelivery; label: string }[] = [
  { id: "niche", label: "По твоей нише" },
  { id: "anecdote", label: "Анекдот" },
  { id: "thought", label: "Простая мысль" },
];
const SIMPLE_DELIVERY_REQUEST: Record<SimpleDelivery, string> = {
  niche: " по моей нише",
  anecdote: " - жизненный анекдот",
  thought: " - простая жизненная мысль",
};

/** Снимок воронки «Видео с подложкой» для сохранённого чата. */
export type OverlayFunnelSnapshot = {
  kind: "funnel";
  step: "upload" | "mode" | "generate";
  selectedIds: string[];
  textMode: HookMode;
  delivery: SimpleDelivery;
  topic: string;
  textLength?: OverlayTextLength | null;
  flow: PodlozhkaFlowSnapshot | null;
};

export function OkiOverlayFunnelEntry({
  api: injectedApi,
  inboxKey,
  podlozhkaApi,
  conversationId,
  onOpenMediaPlan,
  onOpenSubscription,
  onSuggestPrompt,
  chatBusy,
  onPersist,
  initialState,
  onStateChange,
  onStory,
}: {
  /** Открыть отдельный режим сюжетного ролика. */
  onStory?: ((request: string, ownIds: string[]) => void) | undefined;
  /** Сохранённый шаг воронки (возврат в чат из «Мои чаты»). */
  initialState?: OverlayFunnelSnapshot | null | undefined;
  onStateChange?: ((state: OverlayFunnelSnapshot) => void) | undefined;
  /** Сохранить собранный ролик в чат «Мои чаты» (тема - для заголовка «Видео с подложкой · тема»). */
  onPersist?: ((draftId: string, topic: string) => Promise<boolean>) | undefined;
  api?: OverlayFunnelApi | undefined;
  /** Ключ, по которому чат передаёт сюда прикреплённые фото и видео. */
  inboxKey?: string | undefined;
  podlozhkaApi?: PodlozhkaApi | undefined;
  conversationId?: string | null | undefined;
  onOpenMediaPlan?: ((day: string | null) => void) | undefined;
  onOpenSubscription?: (() => void) | undefined;
  onSuggestPrompt?: ((prompt: string) => void) | undefined;
  chatBusy?: boolean | undefined;
}) {
  const fallbackApi = useDefaultOverlayFunnelApi();
  const apiRef = useRef<OverlayFunnelApi>(injectedApi ?? fallbackApi);
  apiRef.current = injectedApi ?? fallbackApi;

  const init = useRef(initialState ?? null).current;
  const [step, setStep] = useState<"upload" | "mode" | "generate">(init?.step ?? "upload");
  const { lang } = useLang();
  const en = lang === "en";
  const T = (ru: string, enText: string) => (en ? enText : ru);
  const [overlays, setOverlays] = useState<UserOverlayItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => [...(init?.selectedIds ?? [])]);
  const [detectedDurations, setDetectedDurations] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<OverlayUpsellStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<OverlayUploadProgress | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [textMode, setTextMode] = useState<HookMode>(init?.textMode ?? "scenario");
  const [delivery, setDelivery] = useState<SimpleDelivery>(init?.delivery ?? "niche");
  const [topic, setTopic] = useState(init?.topic ?? "");
  const [storyOpen, setStoryOpen] = useState(false);
  const [storyText, setStoryText] = useState("");
  const [textLength, setTextLength] = useState<OverlayTextLength | null>(init?.textLength ?? null);
  const flowSnapRef = useRef<PodlozhkaFlowSnapshot | null>(init?.flow ?? null);
  const onStateRef = useRef(onStateChange);
  onStateRef.current = onStateChange;
  const emitState = () => onStateRef.current?.({
    kind: "funnel", step, selectedIds, textMode, delivery, topic, ...(textLength ? { textLength } : {}), flow: flowSnapRef.current,
  });
  useEffect(() => {
    emitState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedIds, textMode, delivery, topic, textLength]);
  const [contentPickerOpen, setContentPickerOpen] = useState(false);
  const [contentVideos, setContentVideos] = useState<GeneratedVideoForOverlay[]>([]);
  const [contentLoading, setContentLoading] = useState(false);
  const [importingContentId, setImportingContentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, statusRes] = await Promise.all([apiRef.current.list(), apiRef.current.status()]);
      setOverlays(listRes.items);
      setStatus(statusRes.status);
      setLimitReached(statusRes.status.uploadsLeft !== null && statusRes.status.uploadsLeft <= 0);
    } catch {
      // Оставляем форму загрузки доступной даже при временной ошибке списка
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const importChat = useServerFn(importChatAttachmentAsOverlay);
  useEffect(() => {
    if (injectedApi || !inboxKey || step === "generate") return;
    return registerOverlayInbox(inboxKey, (items, nextTopic) => {
      setStep("upload");
      if (nextTopic.trim()) setTopic(nextTopic.trim().slice(0, 500));
      void (async () => {
        setUploading(true);
        setError("");
        try {
          for (const [i, item] of items.entries()) {
            setUploadProgress({ index: i + 1, total: items.length, percent: 100, phase: "saving" });
            const res = await importChat({ data: { chatPath: item.chatPath, name: item.name.slice(0, 200) || "photo.jpg" } });
            if (!res.ok) {
              setError(res.error);
              if (res.limitReached) setLimitReached(true);
              break;
            }
            setOverlays((prev) => [res.overlay, ...prev]);
            setSelectedIds((prev) => Array.from(new Set([...prev, res.overlay.id])));
          }
          await refreshStatus();
        } catch {
          setError(en ? "Couldn't add the files. Try again." : "Не получилось добавить файлы. Попробуй ещё раз.");
        } finally {
          setUploading(false);
          setUploadProgress(null);
        }
      })();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectedApi, inboxKey, step, en]);

  const refreshStatus = async () => {
    const nextStatus = await apiRef.current.status().catch(() => null);
    if (nextStatus) {
      setStatus(nextStatus.status);
      setLimitReached(nextStatus.status.uploadsLeft !== null && nextStatus.status.uploadsLeft <= 0);
    }
  };

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    setUploading(true);
    setError("");
    const newlyAdded: string[] = [];
    try {
      for (let idx = 0; idx < list.length; idx++) {
        const file = list[idx]!;
        const validationErr = validateOverlayFileBeforeUpload(file);
        if (validationErr) {
          setError(validationErr);
          break;
        }
        const mime = resolveOverlayMime(file);
        setUploadProgress({ index: idx + 1, total: list.length, percent: 0, phase: "uploading" });

        // Параллельно снимаем длительность и JPEG-превью (с жёстким таймаутом 3.5 сек)
        const metaPromise = isOverlayPhotoMime(mime)
          ? Promise.resolve({ duration: null, previewDataUrl: null })
          : extractOverlayVideoMeta(file).catch(() => ({ duration: null, previewDataUrl: null }));

        const init = await apiRef.current.uploadInit({
          fileName: file.name || "video.mp4",
          size: file.size || 1,
          mime,
        });
        if (!init.ok) {
          setError(init.error);
          if (init.limitReached) setLimitReached(true);
          break;
        }

        const okPut = await apiRef.current.uploadFile(init.uploadUrl, file, (percent) => {
          setUploadProgress({ index: idx + 1, total: list.length, percent, phase: "uploading" });
        });
        if (!okPut) {
          await apiRef.current.cleanup?.({ overlayId: init.overlayId }).catch(() => undefined);
          setError(T("Не получилось загрузить видео. Проверь соединение и попробуй ещё раз.", "Couldn't upload the video. Check your connection and try again."));
          break;
        }

        setUploadProgress({ index: idx + 1, total: list.length, percent: 100, phase: "saving" });
        const meta = await metaPromise;
        const confirmPayload: { overlayId: string; duration?: number | null; previewDataUrl?: string | null } = {
          overlayId: init.overlayId,
        };
        if (meta.duration !== null) confirmPayload.duration = meta.duration;
        if (meta.previewDataUrl !== null) confirmPayload.previewDataUrl = meta.previewDataUrl;

        const confirmed = await apiRef.current.confirm(confirmPayload);
        if (!confirmed.ok) {
          setError(confirmed.error);
          break;
        }
        setOverlays((prev) => [confirmed.overlay, ...prev]);
        newlyAdded.push(confirmed.overlay.id);
      }
      if (newlyAdded.length > 0) {
        setSelectedIds((prev) => Array.from(new Set([...prev, ...newlyAdded])));
      }
      await refreshStatus();
    } catch {
      setError(T("Не получилось загрузить видео. Попробуй ещё раз.", "Couldn't upload the video. Try again."));
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const openContentPicker = async () => {
    if (contentPickerOpen) {
      setContentPickerOpen(false);
      return;
    }
    setContentPickerOpen(true);
    setError("");
    if (!apiRef.current.listGeneratedVideos) return;
    setContentLoading(true);
    try {
      const res = await apiRef.current.listGeneratedVideos();
      setContentVideos(res.items);
    } catch {
      setError(T("Не удалось загрузить видео из Моего контента.", "Couldn't load videos from My content."));
    } finally {
      setContentLoading(false);
    }
  };

  const handleImportContentVideo = async (contentId: string) => {
    if (!apiRef.current.importFromContent || importingContentId) return;
    setImportingContentId(contentId);
    setError("");
    try {
      const res = await apiRef.current.importFromContent({ contentId });
      if (!res.ok) {
        setError(res.error);
        if (res.limitReached) setLimitReached(true);
        return;
      }
      setOverlays((prev) => [res.overlay, ...prev]);
      setSelectedIds((prev) => Array.from(new Set([...prev, res.overlay.id])));
      setContentPickerOpen(false);
      await refreshStatus();
    } catch {
      setError(T("Не удалось добавить видео в подложки. Попробуй ещё раз.", "Couldn't add the video to backings. Try again."));
    } finally {
      setImportingContentId(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openPlans = () => {
    if (onOpenSubscription) onOpenSubscription();
    else requestOpenPlan();
  };

  const selectedOverlays = overlays.filter((o) => selectedIds.includes(o.id));
  const podlozhkaVideos: PodlozhkaVideo[] = selectedOverlays.map((o) => ({
    name: o.fileName,
    url: `${OVERLAY_REF_PREFIX}${o.id}`,
    directVideoUrl: o.videoUrl,
    posterUrl: o.previewUrl,
    duration: o.duration ?? detectedDurations[o.id] ?? null,
  }));

  if (step === "generate" && podlozhkaVideos.length > 0) {
    const requestText =
      textMode === "scenario"
        ? `сценарный ролик${topic.trim() ? ` про ${topic.trim()}` : ""}`
        : `простой ролик${SIMPLE_DELIVERY_REQUEST[delivery]}${topic.trim() ? ` про ${topic.trim()}` : ""}`;
    return (
      <div className="min-w-0 space-y-3" data-testid="oki-overlay-funnel-generate">
        <div className="pl-10">
          <button
            type="button"
            onClick={() => setStep("mode")}
            className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {T("← Изменить подложки или тип текста", "← Change backings or text type")}
          </button>
        </div>
        <OkiPodlozhkaFlow
          video={podlozhkaVideos[0]!}
          videos={podlozhkaVideos}
          request={requestText}
          initialMode={textMode}
          initialLength={textLength ?? defaultTextLength(textMode)}
          delivery={textMode === "simple" ? delivery : undefined}
          conversationId={conversationId}
          onOpenMediaPlan={onOpenMediaPlan}
          onOpenSubscription={onOpenSubscription}
          onSuggestPrompt={onSuggestPrompt}
          chatBusy={chatBusy}
          onPersist={onPersist ? (draftId: string) => onPersist(draftId, requestText) : undefined}
          initialSnapshot={flowSnapRef.current}
          onSnapshot={(snap) => {
            flowSnapRef.current = snap;
            emitState();
          }}
          api={podlozhkaApi}
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-overlay-funnel" data-step={step}>
      {step === "upload" ? (
        <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4" data-testid="oki-overlay-funnel-step-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {T("Шаг 1 из 4 · Загрузка подложек", "Step 1 of 4 · Upload backings")}
            </span>
            <span className="text-xs text-muted-foreground" data-testid="overlay-funnel-quota">
              {status?.uploadsLimit != null
                ? (en ? `Uploaded ${overlays.length} of ${status.uploadsLimit} in demo access` : `Загружено ${overlays.length} из ${status.uploadsLimit} в демо-доступе`)
                : T("Хранение без лимита по подписке", "Unlimited storage with your subscription")}
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
            data-testid="overlay-funnel-dropzone"
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors",
              dragOver ? "border-foreground bg-muted" : "border-border bg-muted/40",
            )}
          >
            <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              {T("Перетащи видео или фото сюда или выбери с устройства", "Drag videos or photos here or pick them from your device")}
            </p>
            <p className="text-xs text-muted-foreground">
              {T("Видео MP4, MOV, WebM до 60 сек и фото JPG, PNG, HEIC. Фото станет видео на 6 сек.", "MP4, MOV, WebM videos up to 60 s and JPG, PNG, HEIC photos. A photo becomes a 6 s video.")}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept={OVERLAY_ACCEPT}
              multiple
              className="hidden"
              data-testid="overlay-funnel-file-input"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            {limitReached ? (
              <button
                type="button"
                onClick={openPlans}
                data-testid="overlay-funnel-subscribe"
                className="mt-1 inline-flex h-10 cursor-pointer items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
              >
                {T("Подписка", "Subscription")}
              </button>
            ) : (
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="overlay-funnel-upload-btn"
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
                >
                  {uploading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                  {uploading && uploadProgress ? formatOverlayUploadProgress(uploadProgress) : uploading ? T("Загружаю...", "Uploading...") : T("Выбрать видео или фото", "Choose video or photo")}
                </button>
                {apiRef.current.listGeneratedVideos && apiRef.current.importFromContent && (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void openContentPicker()}
                    data-testid="overlay-funnel-pick-content"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground hover:border-foreground/40 disabled:opacity-50"
                  >
                    <FolderOpen className="size-3.5" aria-hidden="true" />
                    {T("Выбрать из Моего контента", "Pick from My content")}
                  </button>
                )}
              </div>
            )}

            {uploading && uploadProgress && (
              <div
                className="mt-1 w-full max-w-xs space-y-1.5"
                data-testid="overlay-funnel-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={uploadProgress.percent}
                aria-label={formatOverlayUploadProgress(uploadProgress)}
              >
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{formatOverlayUploadProgress(uploadProgress)}</span>
                  <span>{uploadProgress.percent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-foreground transition-[width] duration-150 ease-out"
                    style={{ width: `${Math.max(4, Math.min(100, uploadProgress.percent))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {contentPickerOpen && (
            <div
              className="space-y-2.5 rounded-xl border border-border bg-muted/40 p-3"
              data-testid="overlay-funnel-content-picker"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">{T("Твои готовые видео из Моего контента", "Your videos from My content")}</p>
                <button
                  type="button"
                  onClick={() => setContentPickerOpen(false)}
                  aria-label={T("Закрыть выбор из Моего контента", "Close My content picker")}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {contentLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                  <LoaderCircle className="size-3.5 animate-spin" />
                  {T("Загружаю твои ролики...", "Loading your videos...")}
                </div>
              ) : contentVideos.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  {T("Готовых видео в Моём контенте пока нет - загрузи файл с устройства.", "No videos in My content yet - upload a file from your device.")}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {contentVideos.map((vid) => {
                    const busy = importingContentId === vid.id;
                    const previewSrc = buildVideoPreviewSrc(vid.videoUrl);
                    const dur = formatDuration(vid.duration, en);
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        disabled={Boolean(importingContentId)}
                        onClick={() => void handleImportContentVideo(vid.id)}
                        data-testid={`overlay-funnel-import-${vid.id}`}
                        className="group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-foreground/50 disabled:opacity-50"
                      >
                        <div className="relative aspect-[9/16] w-full overflow-hidden bg-[#1a1a1a]">
                          {vid.posterUrl ? (
                            <img src={vid.posterUrl} alt={vid.title} className="size-full object-cover" />
                          ) : previewSrc ? (
                            <video
                              src={previewSrc}
                              muted
                              playsInline
                              preload="metadata"
                              className="size-full object-cover"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center">
                              <Film className="size-5 text-muted-foreground" aria-hidden="true" />
                            </div>
                          )}
                          {busy && (
                            <div className="absolute inset-0 flex items-center justify-center bg-background/70">
                              <LoaderCircle className="size-5 animate-spin text-foreground" />
                            </div>
                          )}
                          {dur && (
                            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-background/80 px-2 py-0.5 text-[10px] font-medium text-foreground">
                              {dur}
                            </span>
                          )}
                        </div>
                        <span className="block truncate px-2 py-1.5 text-[11px] font-medium text-foreground">
                          {vid.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" data-testid="overlay-funnel-error" className="text-xs text-foreground">
              {error}
            </p>
          )}

          {!loading && overlays.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {en ? `Or pick from uploaded (${overlays.length}):` : `Или выбери из уже загруженных (${overlays.length}):`}
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4" data-testid="overlay-funnel-existing-grid">
                {overlays.map((item) => {
                  const picked = selectedIds.includes(item.id);
                  const effectiveDuration = item.duration ?? detectedDurations[item.id] ?? null;
                  const dur = formatDuration(effectiveDuration, en);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleSelect(item.id)}
                      aria-pressed={picked}
                      data-testid={`overlay-funnel-pick-${item.id}`}
                      className={cn(
                        "flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-colors",
                        picked
                          ? "border-foreground bg-muted ring-1 ring-foreground"
                          : "border-border bg-card hover:border-foreground/40",
                      )}
                    >
                      <div className="relative aspect-[9/16] w-full overflow-hidden bg-[#1a1a1a]">
                        <OverlayThumb
                          key={`${item.id}:${item.previewUrl ?? ""}`}
                          previewUrl={item.previewUrl}
                          videoUrl={item.videoUrl}
                          fileName={item.fileName}
                          iconClassName="size-5"
                          onDuration={(d) =>
                            setDetectedDurations((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: d }))
                          }
                        />
                        <span
                          className={cn(
                            "absolute top-2 right-2 flex size-5 items-center justify-center rounded-full border transition-colors",
                            picked
                              ? "border-foreground bg-foreground text-background"
                              : "border-border/80 bg-background/70 text-transparent",
                          )}
                          aria-hidden="true"
                        >
                          <Check className="size-3" />
                        </span>
                        {dur && (
                          <span className="absolute bottom-1.5 left-1.5 rounded-full bg-background/80 px-2 py-0.5 text-[10px] font-medium text-foreground">
                            {dur}
                          </span>
                        )}
                      </div>
                      <span className="block truncate px-2 py-1.5 text-[11px] font-medium text-foreground" title={item.fileName}>
                        {item.fileName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-muted-foreground">
              {selectedIds.length > 0 ? (en ? `Backings selected: ${selectedIds.length}` : `Выбрано подложек: ${selectedIds.length}`) : T("Загрузи или выбери хотя бы одну подложку", "Upload or pick at least one backing")}
            </span>
            <button
              type="button"
              disabled={selectedIds.length === 0 && overlays.length === 0}
              onClick={() => {
                if (selectedIds.length === 0 && overlays.length > 0) {
                  setSelectedIds([overlays[0]!.id]);
                }
                setStep("mode");
              }}
              data-testid="overlay-funnel-next-mode"
              className="inline-flex h-10 cursor-pointer items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-40"
            >
              {T("Дальше", "Next")}
            </button>
          </div>
        </div>
      ) : (
        <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4" data-testid="oki-overlay-funnel-step-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {T("Шаг 2 из 4 · Тип текста", "Step 2 of 4 · Text type")}
            </span>
            <button
              type="button"
              onClick={() => setStep("upload")}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {T("← Назад к подложкам", "← Back to backings")}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={T("Тип текста", "Text type")}>
            <button
              type="button"
              role="radio"
              aria-checked={textMode === "simple"}
              onClick={() => { if (textMode !== "simple") { setTextMode("simple"); setTextLength(null); flowSnapRef.current = null; } }}
              data-testid="overlay-funnel-mode-simple"
              className={cn(
                "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                textMode === "simple" ? "border-foreground bg-muted" : "border-border bg-card hover:border-foreground/40",
              )}
            >
              <p className="text-sm font-semibold text-foreground">{T("Простой", "Simple")}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {T("Короткий хук-заголовок на видео и лаконичное описание.", "A short hook headline on the video and a concise caption.")}
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={textMode === "scenario"}
              onClick={() => { if (textMode !== "scenario") { setTextMode("scenario"); setTextLength(null); flowSnapRef.current = null; } }}
              data-testid="overlay-funnel-mode-scenario"
              className={cn(
                "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                textMode === "scenario" ? "border-foreground bg-muted" : "border-border bg-card hover:border-foreground/40",
              )}
            >
              <p className="text-sm font-semibold text-foreground">{T("Сценарный", "Scenario")}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {T("Связный текст на экране под длительность ролика и описание-рассказ по содержанию кадра.", "Connected on-screen text sized to the clip and a story-like caption based on the frame.")}
              </p>
            </button>
          </div>

          {textMode === "simple" && (
            <div className="min-w-0 space-y-1.5" data-testid="overlay-funnel-delivery">
              <p className="text-xs text-muted-foreground">{T("Какую подачу хочешь?", "Which angle do you want?")}</p>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={T("Подача", "Angle")}>
                {SIMPLE_DELIVERY_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={delivery === o.id}
                    onClick={() => setDelivery(o.id)}
                    data-testid={`overlay-funnel-delivery-${o.id}`}
                    className={cn(
                      "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      delivery === o.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {en ? ({ niche: "Your niche", anecdote: "Joke", thought: "Simple thought" } as Record<string, string>)[o.id] ?? o.label : o.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="min-w-0 space-y-1.5" data-testid="overlay-funnel-length">
            <p className="text-xs text-muted-foreground">{T("Длина текста на видео", "On-screen text length")}</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={T("Длина текста", "Text length")}>
              {(["short", "long"] as const).map((l) => {
                const on = (textLength ?? defaultTextLength(textMode)) === l;
                return (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setTextLength(l);
                      const snap = flowSnapRef.current;
                      if (snap?.sources) flowSnapRef.current = { ...snap, sources: Object.fromEntries(Object.entries(snap.sources).map(([k, s]) => [k, { ...s, length: l }])) };
                    }}
                    data-testid={`overlay-funnel-length-${l}`}
                    className={cn(
                      "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {l === "short" ? T("Короткий заголовок", "Short headline") : T("Длинный текст", "Long text")}
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              const snap = flowSnapRef.current;
              if (snap?.sources) flowSnapRef.current = { ...snap, sources: {} };
            }}
            placeholder={T("Тема ролика (опционально - иначе возьму из памяти аккаунта)", "Reel topic (optional - otherwise I'll use your account memory)")}
            data-testid="overlay-funnel-topic"
            className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
          />

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setStep("generate")}
              data-testid="overlay-funnel-start-generation"
              className="inline-flex h-10 cursor-pointer items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
            >
              {T("Подготовить тексты", "Prepare texts")}
            </button>
          </div>
        </div>
      )}
      {onStory && !en && (
        <div className="min-w-0 space-y-2 rounded-2xl border border-border bg-card p-3.5" data-testid="overlay-funnel-story">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">Сюжетный ролик</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Несколько сцен, озвучка, субтитры и музыка. Можно без своих видео.</p>
            </div>
            {!storyOpen && (
              <button type="button" onClick={() => setStoryOpen(true)} data-testid="overlay-funnel-story-open"
                className="inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40">
                Выбрать
              </button>
            )}
          </div>
          {storyOpen && (
            <>
              <textarea rows={4} value={storyText} maxLength={3000} onChange={(e) => setStoryText(e.target.value)} data-testid="overlay-funnel-story-text"
                placeholder="Опиши ролик: чем занимаешься, о чём рассказать, длительность и что зритель должен сделать в конце"
                className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none" />
              <button type="button" disabled={storyText.trim().length < 10} onClick={() => { onStory(storyText.trim(), selectedIds); setStoryOpen(false); setStoryText(""); }} data-testid="overlay-funnel-story-start"
                className="inline-flex h-9 cursor-pointer items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-40">
                Продолжить
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
