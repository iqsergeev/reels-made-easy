import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotPanelState } from "./AutopilotPanel";

/**
 * Компактный индикатор автопилота в «Студии» и «Моём контенте».
 * Клик открывает карточку настроек вверху «Профиля».
 */
export function AutopilotStatusIndicator({
  state,
  onOpen,
  className,
}: {
  state: Pick<AutopilotPanelState, "enabled" | "available" | "tomorrowReady" | "tomorrowNeeded" | "waitingForPlan" | "locked" | "planOnly" | "publish">;
  onOpen: () => void;
  className?: string;
}) {
  const t = useT();
  if (!state.available) return null;
  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = on && Boolean(state.waitingForPlan);
  const showBuffer = on && !waiting && state.tomorrowNeeded > 0;
  return (
    <button
      type="button"
      data-testid="autopilot-indicator"
      onClick={onOpen}
      aria-label={locked ? t.backings.autopilotLockedAria : waiting ? t.backings.autopilotWaitingAria : t.backings.autopilotIndicatorAria(on)}
      className={cn(
        "flex min-w-0 max-w-[760px] flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg py-1 text-left",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <span className="text-[13px] font-semibold leading-tight">
        {locked
          ? t.backings.autopilotLockedLabel
          : waiting
            ? t.backings.autopilotWaitingLabel
            : on
              ? state.publish
                ? t.backings.autopilotPlanOnPublishLabel
                : state.planOnly
                ? t.backings.autopilotPlanOnLabel
                : t.backings.autopilotOnLabel
              : t.backings.autopilotOffLabel}
      </span>
      {showBuffer && (
        <span className="text-[13px] leading-tight text-muted-foreground">
          {t.backings.autopilotTomorrow(state.tomorrowReady, state.tomorrowNeeded)}
        </span>
      )}
    </button>
  );
}
