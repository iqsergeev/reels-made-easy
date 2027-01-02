import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Film, LoaderCircle, Play, Plus, RotateCcw, Trash2, Upload, X } from "lucide-react";
import {
  confirmOverlayUpload,
  deleteOverlay,
  finalizeBulkOverlayUpload,
  getOverlayUpsellStatus,
  listOverlays,
  uploadOverlay,
} from "@/lib/overlays.functions";
import type { OverlayUpsellStatus, UserOverlayItem } from "@/lib/overlays.server";
import {
  formatOverlayUploadProgress,
  OVERLAY_ACCEPT,
  OVERLAY_BULK_MAX_FILES,
  uploadFileWithProgress,
  type OverlayUploadProgress,
} from "@/lib/overlay-upload-client";
import { notifyBackingsChanged, onBackingsChanged } from "@/lib/backings-events";
import { runOverlayUploads, type FailedOverlayUpload } from "@/lib/overlay-upload-runner";
import { requestOpenPlan } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";
import { OverlayThumb } from "./OverlayThumb";
import { OverlayPreviewDialog } from "./OverlayPreviewDialog";

const SavedStoryVideos = lazy(() => import("./SavedStoryVideos").then((m) => ({ default: m.SavedStoryVideos })));
const SavedOverlayDrafts = lazy(() => import("./SavedOverlayDrafts").then((m) => ({ default: m.SavedOverlayDrafts })));

export type OverlayLibraryApi = {
  list: () => Promise<{ ok: true; items: UserOverlayItem[] }>;
  status: () => Promise<{ ok: true; status: OverlayUpsellStatus }>;
  uploadInit: (d: { fileName: string; size: number; mime: string }) => Promise<
    | { ok: true; overlayId: string; filePath: string; uploadUrl: string; token: string }
    | { ok: false; error: string; limitReached?: boolean }
  >;
  uploadFile: (uploadUrl: string, file: File, onProgress?: (percent: number) => void) => Promise<boolean>;
  confirm: (d: {
    overlayId: string;
    duration?: number | null;
    previewDataUrl?: string | null;
    deferAutopilot?: boolean;
  }) => Promise<{ ok: true; overlay: UserOverlayItem } | { ok: false; error: string }>;
  remove: (d: { overlayId: string }) => Promise<{ ok: boolean; error?: string }>;
  finalizeBulk?: (d: { overlayIds: string[] }) => Promise<{ ok: true; synced: number; queued: number; scheduled: number }>;
};

export function useDefaultOverlayApi(): OverlayLibraryApi {
  const listFn = useServerFn(listOverlays);
  const statusFn = useServerFn(getOverlayUpsellStatus);
  const uploadFn = useServerFn(uploadOverlay);
  const confirmFn = useServerFn(confirmOverlayUpload);
  const deleteFn = useServerFn(deleteOverlay);
  const finalizeBulkFn = useServerFn(finalizeBulkOverlayUpload);
  return {
    list: () => listFn(),
    status: () => statusFn(),
    uploadInit: (data) => uploadFn({ data }),
    uploadFile: async (uploadUrl, file, onProgress) => {
      const res = await uploadFileWithProgress(uploadUrl, file, { onProgress });
      return res.ok;
    },
    confirm: (data) => confirmFn({ data }),
    remove: (data) => deleteFn({ data }),
    finalizeBulk: (data) => finalizeBulkFn({ data }),
  };
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "-";
  return `${sec.toFixed(1).replace(/\.0$/, "")} сек`;
}

function pickBulkConcurrency(): number {
  if (typeof window === "undefined") return 3;
  return window.innerWidth < 640 ? 2 : 3;
}

export function OverlayLibrary({
  api: injectedApi,
  onSelectOverlay,
  compact = false,
}: {
  api?: OverlayLibraryApi | undefined;
  onSelectOverlay?: ((item: UserOverlayItem) => void) | undefined;
  compact?: boolean | undefined;
}) {
  const fallbackApi = useDefaultOverlayApi();
  const apiRef = useRef<OverlayLibraryApi>(injectedApi ?? fallbackApi);
  apiRef.current = injectedApi ?? fallbackApi;

  const [items, setItems] = useState<UserOverlayItem[]>([]);
  const [detectedDurations, setDetectedDurations] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<OverlayUpsellStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<OverlayUploadProgress | null>(null);
  const [failedUploads, setFailedUploads] = useState<FailedOverlayUpload[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<UserOverlayItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setLoadFailed(false);
    const statusPromise = apiRef.current.status().catch(() => null);
    try {
      let listRes: Awaited<ReturnType<OverlayLibraryApi["list"]>>;
      try {
        listRes = await apiRef.current.list();
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
        listRes = await apiRef.current.list();
      }
      setItems(listRes.items);
      setLoading(false);
      const statusRes = await statusPromise;
      if (statusRes) {
        setStatus(statusRes.status);
        setLimitReached(statusRes.status.uploadsLeft !== null && statusRes.status.uploadsLeft <= 0);
      }
    } catch {
      setLoadFailed(true);
      setError("Не удалось загрузить библиотеку подложек.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const uploadingRef = useRef(false);
  uploadingRef.current = uploading;
  useEffect(() => {
    const refresh = () => {
      if (uploadingRef.current || document.visibilityState === "hidden") return;
      void apiRef.current.list().then((r) => {
        if (!uploadingRef.current) {
          setItems(r.items);
          setLoadFailed(false);
        }
      }).catch(() => undefined);
    };
    window.addEventListener("focus", refresh);
    const off = onBackingsChanged(() => setTimeout(refresh, 0));
    return () => {
      window.removeEventListener("focus", refresh);
      off();
    };
  }, []);

  const runBatch = async (list: File[]) => {
    if (list.length === 0) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setUploading(true);
    setError("");
    setFailedUploads([]);
    try {
      const res = await runOverlayUploads(apiRef.current, list, {
        onProgress: setUploadProgress,
        onUploaded: (overlay) => setItems((prev) => [overlay, ...prev]),
        concurrency: list.length > 1 ? pickBulkConcurrency() : 1,
        signal: ctrl.signal,
        maxFiles: OVERLAY_BULK_MAX_FILES,
      });
      if (res.error) setError(res.error);
      if (res.failed.length > 0) setFailedUploads(res.failed);
      if (res.uploaded.length > 0) notifyBackingsChanged(res.uploaded.length);
      if (res.limitReached) setLimitReached(true);
      const nextStatus = await apiRef.current.status().catch(() => null);
      if (nextStatus) {
        setStatus(nextStatus.status);
        setLimitReached(nextStatus.status.uploadsLeft !== null && nextStatus.status.uploadsLeft <= 0);
      }
    } catch {
      setError("Не получилось загрузить файл. Попробуй ещё раз.");
    } finally {
      abortRef.current = null;
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await runBatch(Array.from(files));
  };

  const retryFailed = async () => {
    if (uploading || failedUploads.length === 0) return;
    const toRetry = failedUploads.map((f) => f.file);
    await runBatch(toRetry);
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
  };

  const confirmDelete = async (overlayId: string) => {
    setDeletingId(overlayId);
    setError("");
    try {
      const res = await apiRef.current.remove({ overlayId });
      if (!res.ok) {
        setError(res.error || "Не удалось удалить подложку.");
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== overlayId));
      setConfirmDeleteId(null);
      const nextStatus = await apiRef.current.status().catch(() => null);
      if (nextStatus) {
        setStatus(nextStatus.status);
        setLimitReached(nextStatus.status.uploadsLeft !== null && nextStatus.status.uploadsLeft <= 0);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className={cn("w-full min-w-0", compact ? "space-y-3" : "mt-5 space-y-4 pb-40")} data-testid="overlay-library">
      <div
        className={cn(
          "space-y-3 rounded-2xl border bg-card p-4 transition-colors",
          dragActive ? "border-foreground bg-muted/60" : "border-border",
        )}
        onDragOver={(e) => {
          if (limitReached || uploading) return;
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (limitReached || uploading) return;
          if (e.dataTransfer?.files?.length) void handleFiles(e.dataTransfer.files);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">Твои подложки</h2>
            <p className="text-xs text-muted-foreground" data-testid="overlay-library-quota">
              {loading
                ? "Загружаю подложки..."
                : loadFailed
                  ? "Список подложек не загрузился"
                  : status?.uploadsLimit != null
                ? `Загружено ${items.length} из ${status.uploadsLimit} в демо-доступе`
                : `Загружено ${items.length} - хранение без лимита по подписке`}
            </p>
            <p className="text-[11px] text-muted-foreground" data-testid="overlay-library-autopublish-note">
              Видео и фото в одной галерее. Можно выбрать до {OVERLAY_BULK_MAX_FILES} файлов сразу с телефона или компьютера. Фото превращается в видео на 6 секунд. Если включён автопилот, новые подложки идут в его запас.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={`${OVERLAY_ACCEPT},video/*`}
              multiple
              className="hidden"
              data-testid="overlay-library-file-input"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            {limitReached ? (
              <button
                type="button"
                onClick={() => requestOpenPlan()}
                data-testid="overlay-library-subscribe"
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
              >
                Подписка
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="overlay-library-upload"
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
                >
                  {uploading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                  {uploading && uploadProgress
                    ? formatOverlayUploadProgress(uploadProgress)
                    : uploading
                      ? "Загружаю..."
                      : "Догрузить"}
                </button>
                {uploading && (
                  <button
                    type="button"
                    onClick={cancelUpload}
                    data-testid="overlay-library-cancel"
                    aria-label="Остановить загрузку"
                    className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    <span>Стоп</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {uploading && uploadProgress && (
          <div
            className="space-y-1.5"
            data-testid="overlay-library-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadProgress.percent}
            aria-label={formatOverlayUploadProgress(uploadProgress)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>{formatOverlayUploadProgress(uploadProgress)}</span>
              <span>
                {uploadProgress.total > 1
                  ? `Готово ${uploadProgress.completed ?? 0} · в очереди ${uploadProgress.queued ?? 0}${(uploadProgress.failed ?? 0) > 0 ? ` · ошибок ${uploadProgress.failed}` : ""} · ${uploadProgress.percent}%`
                  : `${uploadProgress.percent}%`}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-150 ease-out"
                style={{ width: `${Math.max(4, Math.min(100, uploadProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {!uploading && !limitReached && !compact && (
          <div className="hidden items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground sm:flex">
            <Upload className="size-3.5" aria-hidden="true" />
            <span>Перетащи сюда до {OVERLAY_BULK_MAX_FILES} видео и фото сразу (MP4, MOV, WebM, JPG, PNG, HEIC)</span>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          data-testid="overlay-library-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted px-3.5 py-2.5 text-xs text-foreground"
        >
          <span>{error}</span>
          {loadFailed && (
            <button type="button" onClick={() => void load()} data-testid="overlay-library-reload" className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-foreground px-3 text-[11px] font-semibold text-background hover:opacity-90">
              <RotateCcw className="size-3" aria-hidden="true" />
              <span>Обновить</span>
            </button>
          )}
          {failedUploads.length > 0 && !uploading && (
            <button
              type="button"
              onClick={() => void retryFailed()}
              data-testid="overlay-library-retry-failed"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-foreground px-3 text-[11px] font-semibold text-background hover:opacity-90"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span>Повторить ({failedUploads.length})</span>
            </button>
          )}
        </div>
      )}

      {!injectedApi && !compact && <Suspense fallback={null}><SavedOverlayDrafts /></Suspense>}
      {!injectedApi && !compact && <Suspense fallback={null}><SavedStoryVideos /></Suspense>}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="overlay-library-loading">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="aspect-[9/16] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : loadFailed ? null : items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center" data-testid="overlay-library-empty">
          <Film className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-foreground">Подложек пока нет</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Загрузи короткие вертикальные видео или фото - они появятся здесь и в чате OKI.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="overlay-library-grid">
          {items.map((item) => {
            const confirming = confirmDeleteId === item.id;
            const effectiveDuration = detectedDurations["actual:" + item.id] ?? item.duration ?? detectedDurations[item.id] ?? null;
            return (
              <li
                key={item.id}
                data-testid={`overlay-card-${item.id}`}
                className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
              >
                <button
                  type="button"
                  aria-label={"Смотреть подложку: " + item.fileName}
                  data-testid={"overlay-preview-" + item.id}
                  className="group relative aspect-[9/16] w-full cursor-pointer overflow-hidden bg-[#1a1a1a] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => setPreviewItem(item)}
                >
                  <OverlayThumb
                    key={`${item.id}:${item.previewUrl ?? ""}`}
                    previewUrl={item.previewUrl}
                    videoUrl={item.videoUrl}
                    fileName={item.fileName}
                    onDuration={(d) =>
                      setDetectedDurations((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: d }))
                    }
                  />
                  <span className="pointer-events-none absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/55 text-white" aria-hidden="true">
                    <Play className="ml-0.5 size-5 fill-current" />
                  </span>
                  <span className="absolute bottom-2 left-2 rounded-full bg-[var(--pill)]/90 px-2 py-0.5 text-[11px] font-medium text-foreground">
                    {formatDuration(effectiveDuration)}
                  </span>
                </button>

                <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                  <div className="min-w-0 cursor-pointer" onClick={() => setPreviewItem(item)}>
                    <p className="truncate text-xs font-medium text-foreground" title={item.fileName}>
                      {item.fileName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Роликов: {item.usedCount}
                    </p>
                  </div>

                  {confirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => void confirmDelete(item.id)}
                        data-testid={`overlay-confirm-delete-${item.id}`}
                        className="h-8 flex-1 cursor-pointer rounded-full bg-foreground px-2.5 text-[11px] font-semibold text-background disabled:opacity-50"
                      >
                        Удалить
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-8 cursor-pointer rounded-full border border-border px-2.5 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {onSelectOverlay && (
                        <button
                          type="button"
                          onClick={() => onSelectOverlay(item)}
                          className="h-8 flex-1 cursor-pointer rounded-full bg-[var(--pill)] px-2.5 text-[11px] font-medium text-foreground hover:bg-[#3a3a3a]"
                        >
                          Выбрать
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Удалить подложку"
                        onClick={() => setConfirmDeleteId(item.id)}
                        data-testid={`overlay-delete-${item.id}`}
                        className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-full border border-border px-2.5 text-[11px] text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        {!onSelectOverlay && <span>Удалить</span>}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {previewItem ? (
        <OverlayPreviewDialog
          key={previewItem.id}
          title={previewItem.fileName}
          videoUrl={previewItem.videoUrl}
          previewUrl={previewItem.previewUrl}
          duration={previewItem.duration ?? detectedDurations[previewItem.id] ?? null}
          onClose={() => setPreviewItem(null)}
          onRefresh={async () => {
            const res = await apiRef.current.list();
            const fresh = res.items.find((it) => it.id === previewItem.id);
            return fresh?.videoUrl ?? null;
          }}
          onDuration={(d) => setDetectedDurations((prev) => (prev["actual:" + previewItem.id] === d ? prev : { ...prev, ["actual:" + previewItem.id]: d }))}
          onSelect={onSelectOverlay ? () => onSelectOverlay(previewItem) : undefined}
        />
      ) : null}
    </section>
  );
}
