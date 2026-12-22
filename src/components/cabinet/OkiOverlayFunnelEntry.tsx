import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Film, LoaderCircle, Upload } from "lucide-react";
import {
  confirmOverlayUpload,
  getOverlayUpsellStatus,
  listOverlays,
  uploadOverlay,
} from "@/lib/overlays.functions";
import type { OverlayUpsellStatus, UserOverlayItem } from "@/lib/overlays.server";
import { requestOpenPlan } from "@/lib/plan-limit";
import type { HookMode } from "@/lib/podlozhka-project";
import { cn } from "@/lib/utils";
import { OkiPodlozhkaFlow, type PodlozhkaApi, type PodlozhkaVideo } from "./OkiPodlozhkaFlow";

export const OVERLAY_REF_PREFIX = "overlay://";

export type OverlayFunnelApi = {
  list: () => Promise<{ ok: true; items: UserOverlayItem[] }>;
  status: () => Promise<{ ok: true; status: OverlayUpsellStatus }>;
  uploadInit: (d: { fileName: string; size: number; mime: string }) => Promise<
    | { ok: true; overlayId: string; filePath: string; uploadUrl: string; token: string }
    | { ok: false; error: string; limitReached?: boolean }
  >;
  uploadFile: (uploadUrl: string, file: File) => Promise<boolean>;
  confirm: (d: { overlayId: string; duration?: number | null }) => Promise<
    { ok: true; overlay: UserOverlayItem } | { ok: false; error: string }
  >;
};

function useDefaultOverlayFunnelApi(): OverlayFunnelApi {
  const listFn = useServerFn(listOverlays);
  const statusFn = useServerFn(getOverlayUpsellStatus);
  const uploadFn = useServerFn(uploadOverlay);
  const confirmFn = useServerFn(confirmOverlayUpload);
  return {
    list: () => listFn(),
    status: () => statusFn(),
    uploadInit: (data) => uploadFn({ data }),
    uploadFile: async (uploadUrl, file) => {
      const res = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
      });
      return res.ok;
    },
    confirm: (data) => confirmFn({ data }),
  };
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "";
  return `${sec.toFixed(1).replace(/\.0$/, "")} сек`;
}

/**
 * Встроенная 4-шаговая воронка «Видео с подложкой» строго внутри чата OKI:
 * Шаг 1 - загрузка / выбор подложек (до 5 в демо-доступе, без лимита хранения в подписке).
 * Шаг 2 - выбор типа текста («Простой» или «Сценарный»).
 * Шаг 3-4 - генерация комплекта на каждую подложку, «Создать видео», готовый ролик и апселл.
 */
export function OkiOverlayFunnelEntry({
  api: injectedApi,
  podlozhkaApi,
  conversationId,
  onOpenMediaPlan,
  onOpenSubscription,
  onSuggestPrompt,
  chatBusy,
}: {
  api?: OverlayFunnelApi | undefined;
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

  const [step, setStep] = useState<"upload" | "mode" | "generate">("upload");
  const [overlays, setOverlays] = useState<UserOverlayItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [status, setStatus] = useState<OverlayUpsellStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [textMode, setTextMode] = useState<HookMode>("scenario");
  const [topic, setTopic] = useState("");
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

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError("");
    const newlyAdded: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const init = await apiRef.current.uploadInit({
          fileName: file.name || "video.mp4",
          size: file.size || 1,
          mime: file.type || "video/mp4",
        });
        if (!init.ok) {
          setError(init.error);
          if (init.limitReached) setLimitReached(true);
          break;
        }
        const okPut = await apiRef.current.uploadFile(init.uploadUrl, file);
        if (!okPut) {
          setError("Не получилось загрузить видео. Попробуй ещё раз.");
          break;
        }
        const confirmed = await apiRef.current.confirm({ overlayId: init.overlayId });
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
      const nextStatus = await apiRef.current.status().catch(() => null);
      if (nextStatus) {
        setStatus(nextStatus.status);
        setLimitReached(nextStatus.status.uploadsLeft !== null && nextStatus.status.uploadsLeft <= 0);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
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
  }));

  if (step === "generate" && podlozhkaVideos.length > 0) {
    const requestText =
      textMode === "scenario"
        ? `сценарный ролик${topic.trim() ? ` про ${topic.trim()}` : ""}`
        : `простой ролик${topic.trim() ? ` про ${topic.trim()}` : ""}`;
    return (
      <div className="min-w-0 space-y-3" data-testid="oki-overlay-funnel-generate">
        <div className="pl-10">
          <button
            type="button"
            onClick={() => setStep("mode")}
            className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            ← Изменить подложки или тип текста
          </button>
        </div>
        <OkiPodlozhkaFlow
          video={podlozhkaVideos[0]!}
          videos={podlozhkaVideos}
          request={requestText}
          conversationId={conversationId}
          onOpenMediaPlan={onOpenMediaPlan}
          onOpenSubscription={onOpenSubscription}
          onSuggestPrompt={onSuggestPrompt}
          chatBusy={chatBusy}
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
              Шаг 1 из 4 · Загрузка подложек
            </span>
            <span className="text-xs text-muted-foreground" data-testid="overlay-funnel-quota">
              {status?.uploadsLimit != null
                ? `Загружено ${overlays.length} из ${status.uploadsLimit} в демо-доступе`
                : "Хранение без лимита по подписке"}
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
              Перетащи видео-подложки сюда или выбери с устройства
            </p>
            <p className="text-xs text-muted-foreground">
              MP4 / MOV до 60 сек. Лучше всего работают спокойные лайфстайл-фоны 5-7 сек без речи.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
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
                Подписка
              </button>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                data-testid="overlay-funnel-upload-btn"
                className="mt-1 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
              >
                {uploading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                {uploading ? "Загружаю..." : "Выбрать видео"}
              </button>
            )}
          </div>

          {error && (
            <p role="alert" data-testid="overlay-funnel-error" className="text-xs text-foreground">
              {error}
            </p>
          )}

          {!loading && overlays.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Или выбери из уже загруженных ({overlays.length}):
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="overlay-funnel-existing-grid">
                {overlays.map((item) => {
                  const picked = selectedIds.includes(item.id);
                  const dur = formatDuration(item.duration);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleSelect(item.id)}
                      aria-pressed={picked}
                      data-testid={`overlay-funnel-pick-${item.id}`}
                      className={cn(
                        "flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border p-2 text-left transition-colors",
                        picked
                          ? "border-foreground bg-muted"
                          : "border-border bg-card hover:border-foreground/40",
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#1a1a1a]">
                        {item.previewUrl ? (
                          <img src={item.previewUrl} alt="" className="size-full object-cover" />
                        ) : (
                          <Film className="size-4 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground">{item.fileName}</span>
                        {dur && <span className="block text-[11px] text-muted-foreground">{dur}</span>}
                      </span>
                      {picked && <Check className="size-4 shrink-0 text-foreground" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-muted-foreground">
              {selectedIds.length > 0 ? `Выбрано подложек: ${selectedIds.length}` : "Загрузи или выбери хотя бы одну подложку"}
            </span>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setStep("mode")}
              data-testid="overlay-funnel-next-mode"
              className="inline-flex h-10 cursor-pointer items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-40"
            >
              Дальше
            </button>
          </div>
        </div>
      ) : (
        <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4" data-testid="oki-overlay-funnel-step-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              Шаг 2 из 4 · Тип текста
            </span>
            <button
              type="button"
              onClick={() => setStep("upload")}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              ← Назад к подложкам
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Тип текста">
            <button
              type="button"
              role="radio"
              aria-checked={textMode === "simple"}
              onClick={() => setTextMode("simple")}
              data-testid="overlay-funnel-mode-simple"
              className={cn(
                "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                textMode === "simple" ? "border-foreground bg-muted" : "border-border bg-card hover:border-foreground/40",
              )}
            >
              <p className="text-sm font-semibold text-foreground">Простой</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Короткий хук-заголовок на видео и лаконичное описание.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={textMode === "scenario"}
              onClick={() => setTextMode("scenario")}
              data-testid="overlay-funnel-mode-scenario"
              className={cn(
                "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                textMode === "scenario" ? "border-foreground bg-muted" : "border-border bg-card hover:border-foreground/40",
              )}
            >
              <p className="text-sm font-semibold text-foreground">Сценарный</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                200-300 знаков с интригой на экране и 5-актная история в описании (1 400 - 1 950 знаков).
              </p>
            </button>
          </div>

          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Тема ролика (опционально - иначе возьму из памяти аккаунта)"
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
              Подготовить тексты
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
