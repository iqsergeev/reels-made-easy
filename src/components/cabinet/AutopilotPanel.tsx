import { Switch } from "@/components/ui/switch";
import { cabinetPrimaryPillClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

export type AutopilotPanelState = {
  enabled: boolean;
  available: boolean;
  tomorrowReady: number;
  tomorrowNeeded: number;
  shortage: boolean;
  /** Подложки есть только из воронки нового пользователя - автопилот их не берёт. */
  funnelOnly?: boolean;
  /** Демо израсходовано и подписки нет: автопилот включён, но ничего не соберёт. */
  waitingForPlan?: boolean;
  /** Автопилот закрыт: нет экспресс-распаковки, первых роликов или этапа оплаты. Выключен и недоступен. */
  locked?: boolean;
  busy?: boolean;
  notice?: string | null;
  /** Режим «только в медиаплан» (0095): автопилот собирает ролики и ставит их в медиаплан, публикуешь ты сам. */
  planOnly?: boolean;
};

/**
 * Переключатель «Автопилот» с явным «включён / выключен», строкой буфера на завтра
 * и подсказкой загрузить подложки, если их не хватает.
 */
export function AutopilotPanel({
  state,
  onToggle,
  onUploadMore,
  onOpenPlan,
  className,
  planOnly = false,
}: {
  /** Панель из кнопки «Автопилот» в «Медиаплане»: тексты про сборку и медиаплан, без публикации. */
  planOnly?: boolean;
  state: AutopilotPanelState;
  onToggle: (enabled: boolean) => void;
  onUploadMore?: (() => void) | undefined;
  /** «Выбрать тариф», когда автопилот ждёт подписку. */
  onOpenPlan?: (() => void) | undefined;
  className?: string;
}) {
  const t = useT();
  if (!state.available) return null;
  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = on && Boolean(state.waitingForPlan);
  // Пока ждём подписку, строка про запас на завтра и «загрузи подложку» только путают: собирать всё равно нечем.
  const notice = waiting && state.notice === t.backings.autopilotNeedPay ? null : state.notice;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <p className="text-[13px] font-semibold leading-tight">{planOnly ? t.backings.autopilotPlanTitle : t.backings.autopilot}</p>
        <Switch
          checked={on}
          disabled={state.busy || locked}
          onCheckedChange={onToggle}
          aria-label={
            locked ? t.backings.autopilotLockedAria : planOnly ? t.backings.autopilotPlanAria(on) : t.backings.autopilotAria(on)
          }
          className="data-[state=checked]:bg-brand"
        />
        <span className="text-[13px] text-muted-foreground" aria-live="polite">
          {on ? t.backings.autopilotOnState : t.backings.autopilotOffState}
        </span>
      </div>
      {locked ? (
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground" role="status" data-testid="autopilot-locked-hint">
          {t.backings.autopilotLockedHint}
        </p>
      ) : (
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
          {planOnly ? (on ? t.backings.autopilotPlanOn : t.backings.autopilotPlanOff) : on ? t.backings.autopilotOn : t.backings.autopilotOff}
        </p>
      )}
      {waiting && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2" data-testid="autopilot-waiting-plan">
          <p className="text-[13px] leading-snug text-muted-foreground" role="status">
            {t.backings.autopilotNeedPay}
          </p>
          {onOpenPlan && (
            <button type="button" onClick={onOpenPlan} className={cabinetPrimaryPillClass}>
              {t.profile.toPlan}
            </button>
          )}
        </div>
      )}
      {on && !waiting && state.tomorrowNeeded > 0 && (
        <p className="mt-1 text-[13px] font-medium leading-snug" aria-live="polite">
          {t.backings.autopilotTomorrow(state.tomorrowReady, state.tomorrowNeeded)}
        </p>
      )}
      {on && !waiting && state.shortage && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-[13px] leading-snug text-muted-foreground" role="status">
            {state.funnelOnly ? t.backings.autopilotShortageFunnel : t.backings.autopilotShortage}
          </p>
          {onUploadMore && (
            <button type="button" onClick={onUploadMore} className={cabinetPrimaryPillClass}>
              {t.backings.uploadMore}
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground" role="status">
          {notice}
        </p>
      )}
      {/* Режим Reels и музыка автопилота убраны из интерфейса: сохранённые значения и дефолты остаются в базе. */}
    </div>
  );
}
