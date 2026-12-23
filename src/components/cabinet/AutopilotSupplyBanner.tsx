import { AlertTriangle, X } from "lucide-react";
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
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const message = useAutopilotSupplyMessage(supply, { funnelOnly, tomorrowReady, tomorrowNeeded });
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
        {(onAddBackings || onOpenChat) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {onAddBackings && (
              <button
                type="button"
                onClick={onAddBackings}
                data-testid="autopilot-supply-add-backings"
                className={cabinetPrimaryPillClass}
              >
                {t.backings.autopilotAddBackings}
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
