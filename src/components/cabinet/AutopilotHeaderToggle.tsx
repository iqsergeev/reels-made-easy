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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotFlags } from "@/lib/autopilot-flags";
import { DEFAULT_AUTOPILOT_FLAGS } from "@/lib/autopilot-flags";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import type { AutopilotPanelState } from "./AutopilotPanel";

/**
 * Переключатель автопилота в шапке кабинета. Подпись открывает компактное меню
 * (как меню профиля): мастер вкл/выкл и два флага. Боковой панели настроек больше нет.
 */
export function AutopilotHeaderToggle({
  state,
  onToggle,
  onOpen: _onOpen,
  onOpenPlan,
  showLockedHint,
  flags = DEFAULT_AUTOPILOT_FLAGS,
  onFlagsChange,
  className,
}: {
  state: Pick<AutopilotPanelState, "enabled" | "available" | "waitingForPlan" | "locked" | "busy"> &
    Partial<Pick<AutopilotPanelState, "shortage" | "backingsCount" | "tomorrowReady" | "tomorrowNeeded" | "funnelOnly">>;
  onToggle: (enabled: boolean) => void;
  /** Оставлено для совместимости: подпись больше не открывает боковую панель. */
  onOpen?: () => void;
  /** Если подписки нет, включение открывает выбор тарифа. */
  onOpenPlan?: () => void;
  /** Показать под переключателем подсказку, почему автопилот закрыт. */
  showLockedHint?: boolean;
  flags?: AutopilotFlags;
  onFlagsChange?: (next: AutopilotFlags) => void;
  className?: string;
}) {
  const t = useT();
  const [confirmOff, setConfirmOff] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  if (!state.available) return null;

  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = !locked && Boolean(state.waitingForPlan);
  const busy = Boolean(state.busy);
  const supply = evaluateAutopilotSupply(state);
  const warning = on && !waiting && supply.warning;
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

  const openHint = () => {
    if (waiting) onOpenPlan?.();
  };

  return (
    <div
      className={cn("flex min-w-0 items-center gap-1.5 sm:gap-2", locked && showLockedHint && "flex-wrap", className)}
      data-testid="autopilot-header-toggle"
      data-state={locked ? "locked" : waiting ? "waiting" : warning ? "warning" : on ? "on" : "off"}
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          waiting || warning ? "bg-amber-400" : on ? "bg-emerald-500" : "bg-muted-foreground/50",
        )}
        aria-hidden
      />
      <DropdownMenu
        modal={false}
        open={menuOpen}
        onOpenChange={(next) => {
          if (waiting) {
            openHint();
            return;
          }
          if (locked) return;
          setMenuOpen(next);
        }}
      >
        <DropdownMenuTrigger
          type="button"
          data-testid="autopilot-label"
          aria-label={longLabel}
          onClick={() => {
            if (waiting) onOpenPlan?.();
          }}
          className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-0.5 rounded-sm px-0.5 py-0.5 text-left text-[12px] leading-tight text-foreground underline decoration-dotted decoration-muted-foreground underline-offset-4 transition-colors hover:bg-muted/70 hover:text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[13px] [-webkit-tap-highlight-color:transparent]"
        >
          <span className="line-clamp-2 min-w-0 break-words sm:hidden">{shortLabel}</span>
          <span className="hidden min-w-0 break-words sm:line-clamp-2">{longLabel}</span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          data-testid="autopilot-menu"
          className="w-[min(320px,calc(100vw-24px))] rounded-2xl p-2 shadow-xl"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg px-2 py-2">
            <p className="min-w-0 text-[14px] font-semibold leading-snug">{t.backings.autopilot}</p>
            <Switch
              checked={on}
              disabled={busy || locked}
              onCheckedChange={requestChange}
              aria-label={aria}
              aria-busy={busy || undefined}
              className="data-[state=checked]:bg-brand"
              data-testid="autopilot-menu-master"
            />
          </div>
          <FlagRow
            testId="autopilot-flag-accept"
            label={t.backings.autopilotAcceptBackings}
            checked={flags.acceptBackings}
            disabled={busy || locked}
            onChange={(next) => onFlagsChange?.({ ...flags, acceptBackings: next })}
          />
          <FlagRow
            testId="autopilot-flag-publish"
            label={t.backings.autopilotAutoPublish}
            checked={flags.autoPublish}
            disabled={busy || locked}
            onChange={(next) => onFlagsChange?.({ ...flags, autoPublish: next })}
          />
        </DropdownMenuContent>
      </DropdownMenu>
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

function FlagRow({
  testId,
  label,
  checked,
  disabled,
  onChange,
}: {
  testId: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label
      className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/70"
      data-testid={testId}
    >
      <span className="min-w-0 flex-1 text-[13px] leading-snug">{label}</span>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={label}
        className="mt-0.5 shrink-0 data-[state=checked]:bg-brand"
      />
    </label>
  );
}
