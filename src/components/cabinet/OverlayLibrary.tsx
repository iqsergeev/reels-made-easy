import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Film, LoaderCircle, Plus, Trash2 } from "lucide-react";
import {
  confirmOverlayUpload,
  deleteOverlay,
  getOverlayUpsellStatus,
  listOverlays,
  uploadOverlay,
} from "@/lib/overlays.functions";
import type { OverlayUpsellStatus, UserOverlayItem } from "@/lib/overlays.server";
import {
  buildVideoPreviewSrc,
  extractOverlayVideoMeta,
  formatOverlayUploadProgress,
  resolveOverlayMime,
  uploadFileWithProgress,
  validateOverlayFileBeforeUpload,
  type OverlayUploadProgress,
} from "@/lib/overlay-upload-client";
import { requestOpenPlan } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";

export type OverlayLibraryApi = {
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
  remove: (d: { overlayId: string }) => Promise<{ ok: boolean; error?: string }>;
};

function useDefaultOverlayApi(): OverlayLibraryApi {
  const listFn = useServerFn(listOverlays);
  const statusFn = useServerFn(getOverlayUpsellStatus);
  const uploadFn = useServerFn(uploadOverlay);
  const confirmFn = useServerFn(confirmOverlayUpload);
  const deleteFn = useServerFn(deleteOverlay);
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
  };
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "-";
  return `${sec.toFixed(1).replace(/\.0$/, "")} сек`;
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
  const [error, setError] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [listRes, statusRes] = await Promise.all([apiRef.current.list(), apiRef.current.status()]);
      setItems(listRes.items);
      setStatus(statusRes.status);
      setLimitReached(statusRes.status.uploadsLeft !== null && statusRes.status.uploadsLeft <= 0);
    } catch {
      setError("Не удалось загрузить библиотеку подложек.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    setUploading(true);
    setError("");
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

        const metaPromise = extractOverlayVideoMeta(file).catch(() => ({ duration: null, previewDataUrl: null }));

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
          await apiRef.current.remove({ overlayId: init.overlayId }).catch(() => undefined);
          setError("Не получилось загрузить файл. Проверь соединение и попробуй ещё раз.");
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
        setItems((prev) => [confirmed.overlay, ...prev]);
      }
      const nextStatus = await apiRef.current.status().catch(() => null);
      if (nextStatus) {
        setStatus(nextStatus.status);
        setLimitReached(nextStatus.status.uploadsLeft !== null && nextStatus.status.uploadsLeft <= 0);
      }
    } catch {
      setError("Не получилось загрузить файл. Попробуй ещё раз.");
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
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
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">Твои подложки</h2>
            <p className="text-xs text-muted-foreground" data-testid="overlay-library-quota">
              {status?.uploadsLimit != null
                ? `Загружено ${items.length} из ${status.uploadsLimit} в демо-доступе`
                : `Загружено ${items.length} - хранение без лимита по подписке`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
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
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                data-testid="overlay-library-upload"
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
              >
                {uploading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                {uploading && uploadProgress ? formatOverlayUploadProgress(uploadProgress) : uploading ? "Загружаю..." : "Догрузить"}
              </button>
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

      {error && (
        <div role="alert" data-testid="overlay-library-error" className="rounded-xl border border-border bg-muted px-3.5 py-2.5 text-xs text-foreground">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="overlay-library-loading">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="aspect-[9/16] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center" data-testid="overlay-library-empty">
          <Film className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-foreground">Подложек пока нет</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Загрузи короткие вертикальные видео 5-7 секунд без речи - OKI будет собирать из них ролики.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="overlay-library-grid">
          {items.map((item) => {
            const confirming = confirmDeleteId === item.id;
            const previewSrc = buildVideoPreviewSrc(item.videoUrl);
            const effectiveDuration = item.duration ?? detectedDurations[item.id] ?? null;
            return (
              <li
                key={item.id}
                data-testid={`overlay-card-${item.id}`}
                className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
              >
                <div
                  className={cn(
                    "relative aspect-[9/16] w-full bg-[#1a1a1a]",
                    onSelectOverlay && "cursor-pointer",
                  )}
                  onClick={() => onSelectOverlay?.(item)}
                >
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.fileName} className="size-full object-cover" />
                  ) : previewSrc ? (
                    <video
                      src={previewSrc}
                      muted
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d) && d > 0) {
                          setDetectedDurations((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: d }));
                        }
                      }}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center">
                      <Film className="size-6 text-muted-foreground" aria-hidden="true" />
                    </div>
                  )}
                  <span className="absolute bottom-2 left-2 rounded-full bg-[var(--pill)]/90 px-2 py-0.5 text-[11px] font-medium text-foreground">
                    {formatDuration(effectiveDuration)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                  <div className="min-w-0">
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
    </section>
  );
}
