import { useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, X } from "lucide-react";
import type { UserOverlayItem } from "@/lib/overlays.server";
import { formatOverlayUploadProgress, type OverlayUploadProgress } from "@/lib/overlay-upload-client";
import { runOverlayUploads, type OverlayUploadRunnerApi } from "@/lib/overlay-upload-runner";
import { useDefaultOverlayApi } from "./OverlayLibrary";
import { cabinetPrimaryPillClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import type { AutopilotSupplyStatus } from "@/lib/autopilot-supply";
import { cn } from "@/lib/utils";

/** Подбирает понятный текст предупреждения по причине нехватки подложек/контента. */
export function useAutopilotSupplyMessage(
  supply: AutopilotSupplyStatus,
  opts?: { funnelOnly?: boolean | undefined; tomorrowReady?: number | undefined; tomorrowNeeded?: number | undefined },
): string {
  const t = useT();
  if (!supply.warning || !supply.reason) return "";
  if (supply.reason === "no_backings_and_content") {
    return opts?.funnelOnly ? t.backings.autopilotShortageFunnel : t.backings.autopilotSupplyBoth;
  }
  if (supply.reason === "no_backings") {
    return opts?.funnelOnly ? t.backings.autopilotShortageFunnel : t.backings.autopilotSupplyNoBackings;
  }
  if (supply.reason === "low_backings") {
    return t.backings.autopilotSupplyLowBackings(supply.backingsCount ?? 1);
  }
  if (supply.reason === "no_content") {
    return t.backings.autopilotSupplyNoContent;
  }
  return t.backings.autopilotSupplyLowContent(opts?.tomorrowReady ?? 0, opts?.tomorrowNeeded ?? 0);
}

/**
 * Предупреждение о нехватке подложек или контента при включённом автопилоте.
 * Поверхность - тёмный мат/фон темы с тонкой жёлтой рамкой (amber).
 */
export function AutopilotSupplyBanner({
  supply,
  funnelOnly,
  tomorrowReady,
  tomorrowNeeded,
  onAddBackings,
  onOpenChat,
  onDismiss,
  onBackingsUploaded,
  onDisableAutopilot,
  uploadApi,
  compact = false,
  className,
}: {
  supply: AutopilotSupplyStatus;
  funnelOnly?: boolean | undefined;
  tomorrowReady?: number | undefined;
  tomorrowNeeded?: number | undefined;
  onAddBackings?: (() => void) | undefined;
  onOpenChat?: (() => void) | undefined;
  onDismiss?: (() => void) | undefined;
  /** Если задан - «Добавить подложки» сразу открывает выбор видео и грузит их прямо из баннера. */
  onBackingsUploaded?: ((items: UserOverlayItem[]) => void) | undefined;
  /** «Выключить автопилот» - тот же вызов, что и переключатель в AutopilotSheet. */
  onDisableAutopilot?: (() => Promise<void> | void) | undefined;
  uploadApi?: OverlayUploadRunnerApi | undefined;
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const message = useAutopilotSupplyMessage(supply, { funnelOnly, tomorrowReady, tomorrowNeeded });
  const fallbackApi = useDefaultOverlayApi();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<OverlayUploadProgress | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [disabling, setDisabling] = useState(false);
  const direct = Boolean(onBackingsUploaded);

  const handleDisable = async () => {
    if (!onDisableAutopilot || disabling) return;
    setDisabling(true);
    try {
      await onDisableAutopilot();
    } finally {
      setDisabling(false);
    }
  };

  const handleAddClick = () => {
    if (uploading) return;
    if (direct) {
      // iOS Safari: click() строго синхронно в обработчике тапа.
      inputRef.current?.click();
      return;
    }
    onAddBackings?.();
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    setUploading(true);
    setUploadError("");
    try {
      const res = await runOverlayUploads(uploadApi ?? fallbackApi, list, { onProgress: setProgress });
      if (res.error) setUploadError(res.error);
      if (res.uploaded.length > 0) onBackingsUploaded?.(res.uploaded);
    } catch {
      setUploadError("Не получилось загрузить видео - попробуй ещё раз.");
    } finally {
      setUploading(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  if (!supply.warning || !message) return null;

  return (
    <div
      role="status"
      data-testid="autopilot-supply-banner"
      data-reason={supply.reason ?? ""}
      className={cn(
        "flex min-w-0 items-start gap-3 rounded-2xl border border-amber-400/45 bg-amber-400/10 text-foreground",
        compact ? "px-3 py-2.5" : "px-4 py-3",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug text-foreground">{message}</p>
        {direct && (
          <input
            ref={inputRef}
            type="file"
            accept="video/*"
            multiple
            className="hidden"
            data-testid="autopilot-supply-file-input"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        )}
        {(onAddBackings || onOpenChat || direct || onDisableAutopilot) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(onAddBackings || direct) && (
              <button
                type="button"
                onClick={handleAddClick}
                disabled={uploading}
                aria-busy={uploading}
                data-testid="autopilot-supply-add-backings"
                className={cn(cabinetPrimaryPillClass, "gap-1.5 disabled:cursor-wait disabled:opacity-80")}
              >
                {uploading && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                {uploading && progress
                  ? formatOverlayUploadProgress(progress)
                  : uploading
                    ? "Загружаем..."
                    : t.backings.autopilotAddBackings}
              </button>
            )}
            {onDisableAutopilot && (
              <button
                type="button"
                onClick={() => void handleDisable()}
                disabled={disabling}
                aria-busy={disabling}
                data-testid="autopilot-supply-disable"
                className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-3 text-[12px] font-medium leading-none text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-80"
              >
                {disabling && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                {disabling ? "Выключаем..." : t.backings.autopilotDisable}
              </button>
            )}
            {onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                data-testid="autopilot-supply-open-oki"
                className="inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] px-3 text-[12px] font-medium leading-none text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.backings.autopilotCreateInOki}
              </button>
            )}
          </div>
        )}
        {uploading && progress && (
          <div
            className="mt-2 h-1 w-full min-w-0 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            data-testid="autopilot-supply-progress"
          >
            <div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: Math.max(4, Math.min(100, progress.percent)) + "%" }} />
          </div>
        )}
        {uploadError && (
          <p className="mt-2 text-[12px] leading-snug text-muted-foreground" role="alert" data-testid="autopilot-supply-upload-error">
            {uploadError}
          </p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.backings.autopilotDismissWarning}
          data-testid="autopilot-supply-dismiss"
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
