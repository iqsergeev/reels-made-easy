import { CalendarCheck, Clock, Layers, X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";
import { AutopilotDot } from "./AutopilotDot";
import { AutopilotPanel, type AutopilotPanelState } from "./AutopilotPanel";

/** Модальное окно / нижняя шторка «Автопилот» по нажатию на верхнюю плашку. */
export function AutopilotSheet({
  open,
  onClose,
  state,
  accounts = [],
  onToggle,
  onUploadMore,
  onOpenChat,
  onOpenPlan,
  onTogglePublish,
  onToggleGenerateCover,
  onConnectAccount,
}: {
  open: boolean;
  onClose: () => void;
  state: AutopilotPanelState & { onToggle: (enabled: boolean) => void; onUploadMore?: () => void };
  accounts?: HandleAccount[] | undefined;
  onToggle: (enabled: boolean) => void;
  onUploadMore?: (() => void) | undefined;
  onOpenChat?: (() => void) | undefined;
  onOpenPlan?: (() => void) | undefined;
  onTogglePublish?: ((publish: boolean) => void) | undefined;
  onToggleGenerateCover?: ((enabled: boolean) => void) | undefined;
  onConnectAccount?: (() => void) | undefined;
}) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = on && Boolean(state.waitingForPlan);
  const supply = evaluateAutopilotSupply({
      enabled: on,
      locked,
      waitingForPlan: waiting,
      backingsCount: state.backingsCount,
      shortage: state.shortage,
      tomorrowReady: state.tomorrowReady,
      tomorrowNeeded: state.tomorrowNeeded,
    });
  const warning = on && !waiting && supply.warning;

  const statusPillLabel = locked
    ? t.backings.autopilotLockedLabel
    : waiting
      ? t.backings.autopilotWaitingLabel
      : warning
        ? supply.missingBackings || supply.lowBackings
          ? t.mediaplan.autopilotStatusWarningBackings
          : t.mediaplan.autopilotStatusWarningContent
        : on
          ? state.publish
            ? t.mediaplan.autopilotStatusPublishing
            : t.mediaplan.autopilotStatusOn
          : t.mediaplan.autopilotStatusOff;

  const statusSummary = locked
    ? t.backings.autopilotLockedHint
    : waiting
      ? t.backings.autopilotNeedPay
      : on
        ? state.publish
          ? t.backings.autopilotPlanOnPublishLabel
          : t.backings.autopilotPlanOnLabel
        : t.backings.autopilotOffLabel;

  return (
    <div className="fixed inset-0 z-[100]" data-testid="autopilot-sheet">
      <button
        type="button"
        aria-label={t.settings.close}
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.backings.autopilotPlanTitle}
        tabIndex={-1}
        className={cn(
          "absolute inset-x-0 bottom-0 flex max-h-[90dvh] w-full min-w-0 flex-col overflow-hidden rounded-t-3xl border-t border-border bg-background pb-[env(safe-area-inset-bottom)] shadow-2xl outline-none",
          "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[85dvh] sm:w-[min(92vw,460px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:pb-0",
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <AutopilotDot on={on} warning={warning} />
            <h2 className="truncate text-[17px] font-semibold text-foreground">{t.backings.autopilotPlanTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settings.close}
            className={cn(
              "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              sheetCloseFocusClass,
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 pb-5 pt-4 sm:px-5">
          {/* Живой статус, запас на завтра и подключённые соцсети */}
          <section
            data-testid="autopilot-sheet-status"
            data-on={on ? "true" : "false"}
            data-warning={warning ? "true" : "false"}
            className={cn(
              "min-w-0 rounded-2xl border bg-card p-3.5",
              warning ? "border-amber-400/55" : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex min-h-7 max-w-full items-center gap-2 rounded-full border px-2.5 py-1 text-[12px] font-semibold leading-tight",
                  warning
                    ? "border-amber-400/55 bg-amber-400/12 text-amber-700 dark:text-amber-300"
                    : on
                      ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-[var(--pill)] text-muted-foreground",
                )}
              >
                <AutopilotDot on={on} warning={warning} className="size-2" />
                <span className="truncate">{statusPillLabel}</span>
              </span>
            </div>
            <p className="mt-2 text-[13px] font-medium leading-snug text-foreground">{statusSummary}</p>
            {on && !waiting && state.tomorrowNeeded > 0 && (
              <p className="mt-1 text-[13px] leading-snug text-muted-foreground" data-testid="autopilot-sheet-tomorrow">
                {t.backings.autopilotTomorrow(state.tomorrowReady, state.tomorrowNeeded)}
              </p>
            )}
            <div className="mt-3 border-t border-border pt-2.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                {t.backings.autopilotConnectedAccounts}
              </p>
              {accounts.length > 0 ? (
                <AccountHandleList accounts={accounts} className="mt-1.5" />
              ) : (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] text-muted-foreground">{t.backings.autopilotNoAccounts}</p>
                  {onConnectAccount && (
                    <button
                      type="button"
                      onClick={onConnectAccount}
                      className="inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] px-3 text-[12px] font-medium leading-none text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t.backings.autopilotPublishConnect}
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Что такое автопилот и что он даёт */}
          <section data-testid="autopilot-sheet-info" className="min-w-0 rounded-2xl border border-border bg-card p-3.5">
            <h3 className="text-[14px] font-semibold leading-snug text-foreground">{t.backings.autopilotInfoTitle}</h3>
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{t.backings.autopilotInfoLead}</p>
            <ul className="mt-3 space-y-2">
              <li className="flex min-w-0 items-start gap-2.5 text-[13px] leading-snug text-foreground">
                <CalendarCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">{t.backings.autopilotBenefitRoutine}</span>
              </li>
              <li className="flex min-w-0 items-start gap-2.5 text-[13px] leading-snug text-foreground">
                <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">{t.backings.autopilotBenefitSchedule}</span>
              </li>
              <li className="flex min-w-0 items-start gap-2.5 text-[13px] leading-snug text-foreground">
                <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">{t.backings.autopilotBenefitSupply}</span>
              </li>
            </ul>
          </section>

          {/* Управление: включение, отключение, публикация и запас подложек */}
          <section data-testid="autopilot-sheet-controls" className="min-w-0 rounded-2xl border border-border bg-card p-3.5">
            <AutopilotPanel
              planOnly={!state.enabled || state.planOnly === true}
              state={state}
              onToggle={onToggle}
              onUploadMore={onUploadMore}
              onOpenChat={onOpenChat}
              onOpenPlan={onOpenPlan}
              onTogglePublish={onTogglePublish}
              onToggleGenerateCover={onToggleGenerateCover}
              onConnectAccount={onConnectAccount}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
