import { Switch } from "@/components/ui/switch";
import { cabinetPrimaryPillClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { useId } from "react";
import { ReelsModeToggle } from "./ReelsModeToggle";
import { AutopilotMusicSettings } from "./AutopilotMusicSettings";
import { AutopilotReelTypeSettings } from "./AutopilotReelTypeSettings";

export type AutopilotPanelState = {
  enabled: boolean;
  available: boolean;
  tomorrowReady: number;
  tomorrowNeeded: number;
  shortage: boolean;
  busy?: boolean;
  notice?: string | null;
};

/**
 * Переключатель «Автопилот» с явным «включён / выключен», строкой буфера на завтра
 * и подсказкой загрузить подложки, если их не хватает.
 */
export function AutopilotPanel({
  state,
  onToggle,
  onUploadMore,
  className,
}: {
  state: AutopilotPanelState;
  onToggle: (enabled: boolean) => void;
  onUploadMore?: (() => void) | undefined;
  className?: string;
}) {
  const t = useT();
  const reelsId = useId();
  if (!state.available) return null;
  const on = state.enabled;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <p className="text-[13px] font-semibold leading-tight">{t.backings.autopilot}</p>
        <Switch
          checked={on}
          disabled={state.busy}
          onCheckedChange={onToggle}
          aria-label={t.backings.autopilotAria(on)}
          className="data-[state=checked]:bg-brand"
        />
        <span className="text-[13px] text-muted-foreground" aria-live="polite">
          {on ? t.backings.autopilotOnState : t.backings.autopilotOffState}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{on ? t.backings.autopilotOn : t.backings.autopilotOff}</p>
      {on && state.tomorrowNeeded > 0 && (
        <p className="mt-1 text-[13px] font-medium leading-snug" aria-live="polite">
          {t.backings.autopilotTomorrow(state.tomorrowReady, state.tomorrowNeeded)}
        </p>
      )}
      {on && state.shortage && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-[13px] leading-snug text-muted-foreground" role="status">
            {t.backings.autopilotShortage}
          </p>
          {onUploadMore && (
            <button type="button" onClick={onUploadMore} className={cabinetPrimaryPillClass}>
              {t.backings.uploadMore}
            </button>
          )}
        </div>
      )}
      {state.notice && (
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground" role="status">
          {state.notice}
        </p>
      )}
      {/* Какие ролики собирает автопилот: простые, сценарные или по очереди. */}
      <AutopilotReelTypeSettings className="mt-3 border-t border-border pt-3" />
      {/* Режим Reels в Instagram - рядом с автопилотом, тот же вид переключателя. */}
      <ReelsModeToggle className="mt-3 border-t border-border pt-3" idPrefix={reelsId} />
      <AutopilotMusicSettings className="mt-3 border-t border-border pt-3" />
    </div>
  );
}
