import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotPanelState } from "./AutopilotPanel";

/**
 * Переключатель автопилота в шапке кабинета: включён, выключен или ждёт подписку.
 * Тот же setGalleryAutopilot, что и в «Профиле». Выключение просит короткое подтверждение:
 * ролики снимутся с публикации.
 */
export function AutopilotHeaderToggle({
  state,
  onToggle,
  onOpen,
  onOpenPlan,
  showLockedHint,
  className,
}: {
  state: Pick<AutopilotPanelState, "enabled" | "available" | "waitingForPlan" | "locked" | "busy">;
  onToggle: (enabled: boolean) => void;
  /** Клик по подписи открывает настройки автопилота в «Профиле». */
  onOpen?: () => void;
  /** Если подписки нет, включение открывает выбор тарифа. */
  onOpenPlan?: () => void;
  /** Показать под переключателем подсказку, почему автопилот закрыт. */
  showLockedHint?: boolean;
  className?: string;
}) {
  const t = useT();
  const [confirmOff, setConfirmOff] = useState(false);
  if (!state.available) return null;

  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = !locked && Boolean(state.waitingForPlan);
  const busy = Boolean(state.busy);
  const longLabel = locked
    ? t.backings.autopilotLockedLabel
    : waiting
    ? t.backings.autopilotWaitingLabel
    : on
      ? t.backings.autopilotOnLabel
      : t.backings.autopilotOffLabel;
  const shortLabel = locked
    ? t.backings.autopilotShortLocked
    : waiting
    ? t.backings.autopilotShortWaiting
    : on
      ? t.backings.autopilotShortOn
      : t.backings.autopilotShortOff;
  const aria = locked
    ? t.backings.autopilotLockedAria
    : waiting
      ? t.backings.autopilotWaitingHeaderAria
      : t.backings.autopilotAria(on);

  const openHint = () => {
    if (waiting) onOpenPlan?.();
    else onOpen?.();
  };

  const requestChange = (next: boolean) => {
    if (busy || locked) return;
    if (waiting && next) {
      onOpenPlan?.();
      return;
    }
    if (on && !next) {
      setConfirmOff(true);
      return;
    }
    onToggle(next);
  };

  return (
    <div
      className={cn("flex min-w-0 items-center gap-1.5 sm:gap-2", locked && showLockedHint && "flex-wrap", className)}
      data-testid="autopilot-header-toggle"
      data-state={locked ? "locked" : waiting ? "waiting" : on ? "on" : "off"}
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          waiting ? "bg-amber-500" : on ? "bg-emerald-500" : "bg-muted-foreground/50",
        )}
        aria-hidden
      />
      <button
        type="button"
        data-testid="autopilot-label"
        onClick={openHint}
        aria-label={longLabel}
        className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-0.5 rounded-sm px-0.5 py-0.5 text-left text-[12px] leading-tight text-foreground underline decoration-dotted decoration-muted-foreground underline-offset-4 transition-colors hover:bg-muted/70 hover:text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[13px] [-webkit-tap-highlight-color:transparent]"
      >
        {/* «Автопилот публикации: вкл» длиннее прежнего - переносим на вторую строку, а не обрезаем. */}
        <span className="line-clamp-2 min-w-0 break-words sm:hidden">{shortLabel}</span>
        <span className="hidden min-w-0 break-words sm:line-clamp-2">{longLabel}</span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      <Switch
        checked={on}
        disabled={busy || locked}
        onCheckedChange={requestChange}
        aria-label={aria}
        aria-busy={busy || undefined}
        className="data-[state=checked]:bg-brand"
      />
      {locked && showLockedHint ? (
        <p
          className="w-full min-w-0 basis-full break-words text-[12px] leading-snug text-muted-foreground"
          data-testid="autopilot-locked-hint"
        >
          {t.backings.autopilotLockedHint}
        </p>
      ) : null}
      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.backings.autopilotOffConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.backings.autopilotOffConfirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.backings.autopilotOffConfirmCancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmOff(false);
                onToggle(false);
              }}
            >
              {t.backings.autopilotOffConfirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
