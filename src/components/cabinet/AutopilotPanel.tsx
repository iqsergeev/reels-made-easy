import { useEffect, useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { cabinetPrimaryPillClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotPublishMissing } from "@/lib/autopilot-publish";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AutopilotDot } from "./AutopilotDot";
import { useAutopilotSupplyMessage } from "./AutopilotSupplyBanner";

export type AutopilotPanelState = {
  enabled: boolean;
  available: boolean;
  tomorrowReady: number;
  tomorrowNeeded: number;
  shortage: boolean;
  /** Число доступных подложек в библиотеке автопилота. */
  backingsCount?: number | undefined;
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
  /** «Публиковать сам» (1.470, autopilot_auto_publish): автопилот сам ставит ролики из медиаплана в публикацию. */
  publish?: boolean;
  /** Чего не хватает для публикации (подписка, автопостинг, аккаунт). null - всё готово. */
  publishMissing?: AutopilotPublishMissing;
  publishBusy?: boolean;
  /** «Генерировать обложку» (profiles.autopilot_generate_cover): по умолчанию выключен. */
  generateCover?: boolean;
  generateCoverBusy?: boolean;
};

/**
 * Переключатель «Автопилот» с явным «включён / выключен», строкой буфера на завтра
 * и подсказкой загрузить подложки, если их не хватает.
 */
export function AutopilotPanel({
  state,
  onToggle,
  onUploadMore,
  onOpenChat,
  onOpenPlan,
  className,
  planOnly = false,
  onTogglePublish,
  onToggleGenerateCover,
  onConnectAccount,
}: {
  /** Тумблер «Публиковать сам» (только в панели из «Медиаплана»). Включение - после подтверждения. */
  onTogglePublish?: ((publish: boolean) => void) | undefined;
  /** Тумблер «Генерировать обложку» в настройках автопилота (по умолчанию выключен). */
  onToggleGenerateCover?: ((enabled: boolean) => void) | undefined;
  /** «Подключи аккаунт» - экран подключения аккаунта. */
  onConnectAccount?: (() => void) | undefined;
  /** Панель из кнопки «Автопилот» в «Медиаплане»: тексты про сборку и медиаплан, без публикации. */
  planOnly?: boolean;
  state: AutopilotPanelState;
  onToggle: (enabled: boolean) => void;
  onUploadMore?: (() => void) | undefined;
  /** «Собрать в OKI» при нехватке готового контента. */
  onOpenChat?: (() => void) | undefined;
  /** «Выбрать тариф», когда автопилот ждёт подписку. */
  onOpenPlan?: (() => void) | undefined;
  className?: string;
}) {
  const t = useT();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const confirmRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (confirmPublish && !state.publish) confirmRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [confirmPublish, state.publish]);
  const supply = evaluateAutopilotSupply(state);
  const supplyMessage = useAutopilotSupplyMessage(supply, {
    funnelOnly: state.funnelOnly,
    tomorrowReady: state.tomorrowReady,
    tomorrowNeeded: state.tomorrowNeeded,
  });
  if (!state.available) return null;
  const locked = Boolean(state.locked);
  const on = state.enabled && !locked;
  const waiting = on && Boolean(state.waitingForPlan);
  // Пока ждём подписку, строка про запас на завтра и «загрузи подложку» только путают: собирать всё равно нечем.
  const notice = waiting && state.notice === t.backings.autopilotNeedPay ? null : state.notice;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <AutopilotDot on={on} warning={supply.warning} />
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
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground" data-testid="autopilot-scripted-only-note">
        {t.backings.autopilotScriptedOnly}
      </p>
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
      {on && !waiting && (state.shortage || supply.warning) && (
        <div
          className="mt-2.5 flex min-w-0 flex-col gap-2 rounded-xl border border-amber-400/45 bg-amber-400/10 p-3"
          data-testid="autopilot-supply-warning"
        >
          <p className="text-[13px] leading-snug text-foreground" role="status">
            {state.shortage
              ? state.funnelOnly
                ? t.backings.autopilotShortageFunnel
                : t.backings.autopilotShortage
              : supplyMessage}
          </p>
          {(onUploadMore || onOpenChat) && (
            <div className="flex flex-wrap items-center gap-2">
              {onUploadMore && (
                <button type="button" onClick={onUploadMore} className={cabinetPrimaryPillClass}>
                  {t.backings.uploadMore}
                </button>
              )}
              {onOpenChat && (
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] px-3 text-[12px] font-medium leading-none text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t.backings.autopilotCreateInOki}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {notice && (
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground" role="status">
          {notice}
        </p>
      )}
      {/* «Публиковать сам» виден всегда, когда панель открыта: и при включённом автопилоте без режима «только в медиаплан». */}
      {onTogglePublish && !locked && (
        <div className="mt-4 min-w-0 border-t border-border pt-4" data-testid="autopilot-publish">
          <div className="flex min-w-0 items-center gap-2">
            <p className="text-[13px] font-semibold leading-tight">{t.backings.autopilotPublish}</p>
            <Switch
              checked={Boolean(state.publish)}
              disabled={state.publishBusy}
              onCheckedChange={(next) => {
                if (next) setConfirmPublish(true);
                else {
                  setConfirmPublish(false);
                  onTogglePublish(false);
                }
              }}
              aria-label={t.backings.autopilotPublishAria(Boolean(state.publish))}
              data-testid="autopilot-publish-switch"
              className="data-[state=checked]:bg-brand"
            />
            <span className="text-[13px] text-muted-foreground" aria-live="polite">
              {state.publish ? t.backings.autopilotOnState : t.backings.autopilotOffState}
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            {state.publish ? (on ? t.backings.autopilotPublishOnHint : t.backings.autopilotPublishIdleHint) : t.backings.autopilotPublishOffHint}
          </p>
          {confirmPublish && !state.publish && (
            <div
              role="alertdialog"
              aria-labelledby="autopilot-publish-confirm-title"
              aria-describedby="autopilot-publish-confirm-text"
              data-testid="autopilot-publish-confirm"
              ref={confirmRef}
              className="mt-3 min-w-0 rounded-xl border border-border bg-muted/40 p-3"
            >
              <p id="autopilot-publish-confirm-title" className="text-[14px] font-semibold leading-tight">
                {t.backings.autopilotPublishConfirmTitle}
              </p>
              <p id="autopilot-publish-confirm-text" className="mt-1 text-[13px] leading-snug text-muted-foreground">
                {t.backings.autopilotPublishConfirmText}
              </p>
              <div className="mt-3 flex min-w-0 flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="autopilot-publish-confirm-yes"
                  className={cabinetPrimaryPillClass}
                  onClick={() => {
                    setConfirmPublish(false);
                    onTogglePublish(true);
                  }}
                >
                  {t.backings.autopilotPublishConfirmAction}
                </button>
                <button
                  type="button"
                  data-testid="autopilot-publish-confirm-no"
                  className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-[14px] font-medium hover:bg-muted"
                  onClick={() => setConfirmPublish(false)}
                >
                  {t.backings.autopilotPublishConfirmCancel}
                </button>
              </div>
            </div>
          )}
          {state.publish && state.publishMissing && (
            <div className="mt-2 flex min-w-0 flex-col items-start gap-2" data-testid="autopilot-publish-missing" data-missing={state.publishMissing}>
              <p className="text-[13px] font-medium leading-snug" role="status">
                {t.backings.autopilotPublishMissing[state.publishMissing]}
              </p>
              {state.publishMissing === "subscription" || state.publishMissing === "addon" ? (
                onOpenPlan && (
                  <button type="button" onClick={onOpenPlan} className={cabinetPrimaryPillClass}>
                    {t.profile.toPlan}
                  </button>
                )
              ) : (
                onConnectAccount && (
                  <button type="button" onClick={onConnectAccount} className={cabinetPrimaryPillClass} data-testid="autopilot-publish-connect">
                    {t.backings.autopilotPublishConnect}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}
      {onToggleGenerateCover && !locked && (
        <div className="mt-4 min-w-0 border-t border-border pt-4" data-testid="autopilot-generate-cover">
          <div className="flex min-w-0 items-center gap-2">
            <p className="text-[13px] font-semibold leading-tight">{t.backings.autopilotGenerateCover}</p>
            <Switch
              checked={Boolean(state.generateCover)}
              disabled={state.busy || state.generateCoverBusy}
              onCheckedChange={onToggleGenerateCover}
              aria-label={t.backings.autopilotGenerateCoverAria(Boolean(state.generateCover))}
              data-testid="autopilot-generate-cover-switch"
              className="data-[state=checked]:bg-brand"
            />
            <span className="text-[13px] text-muted-foreground" aria-live="polite">
              {state.generateCover ? t.backings.autopilotOnState : t.backings.autopilotOffState}
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            {state.generateCover ? t.backings.autopilotGenerateCoverOnHint : t.backings.autopilotGenerateCoverOffHint}
          </p>
        </div>
      )}
      {/* Режим Reels и музыка автопилота убраны из интерфейса: сохранённые значения и дефолты остаются в базе. */}
    </div>
  );
}
