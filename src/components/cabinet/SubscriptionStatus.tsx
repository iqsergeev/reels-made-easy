import { CircleDashed } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import type { SubscriptionTier } from "@/lib/subscription";
import { cn } from "@/lib/utils";
import { AutopilotDot } from "./AutopilotDot";

/** «14.01» из ISO-даты окончания подписки (по Москве). Пусто, если даты нет или она не читается. */
export function formatSubscriptionEnd(expiresAt: string | null | undefined): string {
  if (!expiresAt) return "";
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return "";
  const parts = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", timeZone: "Europe/Moscow" }).formatToParts(new Date(ms));
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return day && month ? day + "." + month : "";
}

/**
 * Статус в меню, рядом с «ИИ-лимитом» (и компактно - в шапке телефона рядом с аватаром).
 * Нет подписки: «Подписка не оплачена» и «Оформить» - ведёт в «Оплату и подписку».
 * Подписка есть: статус автопилота «Автопилот включён» (зелёная лампочка) или «Автопилот выключен» (серая),
 * под ним «Подписка активна до ДД.ММ»; нажатие открывает «Медиаплан». Это не пункт меню.
 * Только цвета темы и зелёный/серый, без акцентных.
 */
export function SubscriptionStatus({
  active,
  tier,
  expiresAt,
  autopilotOn = false,
  autopilotWarning = false,
  autopilotWarningLabel,
  onSubscribe,
  onOpenAutopilot,
  compact = false,
  className,
}: {
  active: boolean;
  tier?: SubscriptionTier | null | undefined;
  expiresAt?: string | null;
  /** Автопилот включён (то же состояние, что и в «Медиаплане»). */
  autopilotOn?: boolean;
  /** Жёлтое предупреждение: автопилот включён, но не хватает подложек или контента. */
  autopilotWarning?: boolean;
  /** Короткий текст для жёлтой плашки (например «Автопилот: подложки»). */
  autopilotWarningLabel?: string | undefined;
  onSubscribe: () => void;
  /** Открыть «Медиаплан». Нет - строка автопилота просто надпись. */
  onOpenAutopilot?: (() => void) | undefined;
  /** Короткая плашка для телефонной шапки. */
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const s = t.subStatus;
  const isWarning = active && autopilotOn && autopilotWarning;
  const activeLabel = autopilotOn
    ? isWarning
      ? (autopilotWarningLabel ?? s.autopilotWarningBackings)
      : s.autopilotOn
    : s.autopilotOff;
  const autopilotDataState = active && autopilotOn ? (isWarning ? "warning" : "on") : "off";

  if (compact) {
    const label = active ? activeLabel : s.none;
    const onClick = active ? onOpenAutopilot : onSubscribe;
    return (
      <button
        type="button"
        data-testid="subscription-status-compact"
        data-active={active ? "true" : "false"}
        data-autopilot={autopilotDataState}
        aria-label={active ? (isWarning ? s.autopilotWarningAria : s.autopilotAria(autopilotOn)) : s.subscribeAria}
        onClick={onClick}
        disabled={!onClick}
        className={cn(
          "cabinet-glass cabinet-glass-pill inline-flex h-10 min-w-0 max-w-[46vw] cursor-pointer items-center gap-1.5 px-2.5 text-[12px] font-medium leading-none transition-colors hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
          active ? "text-foreground" : "text-muted-foreground",
          isWarning && "border-amber-400/55",
          className,
        )}
      >
        {active ? (
          <AutopilotDot on={autopilotOn} warning={isWarning} className="size-2" />
        ) : (
          <CircleDashed className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0 truncate">{label}</span>
      </button>
    );
  }

  if (active) {
    const formattedDate = formatSubscriptionEnd(expiresAt);
    const end = tier
      ? s.activeTier(t.subscriptionPage.launch[tier], formattedDate)
      : s.active(formattedDate);
    const body = (
      <>
        <AutopilotDot on={autopilotOn} warning={isWarning} className="ml-[3px] mr-[3px]" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span data-testid="subscription-status-text" className="truncate text-[13px] font-medium leading-tight">
            {activeLabel}
          </span>
          <span data-testid="subscription-status-end" className="truncate text-[12px] leading-tight text-muted-foreground">
            {end}
          </span>
        </span>
      </>
    );
    return onOpenAutopilot ? (
      <button
        type="button"
        data-testid="subscription-status"
        data-active="true"
        data-autopilot={autopilotDataState}
        aria-label={isWarning ? s.autopilotWarningAria : s.autopilotAria(autopilotOn)}
        onClick={onOpenAutopilot}
        className={cn(
          "flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isWarning && "border border-amber-400/45 bg-amber-400/10",
          className,
        )}
      >
        {body}
      </button>
    ) : (
      <div
        data-testid="subscription-status"
        data-active="true"
        data-autopilot={autopilotDataState}
        className={cn(
          "flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-3 py-1.5",
          isWarning && "border border-amber-400/45 bg-amber-400/10",
          className,
        )}
      >
        {body}
      </div>
    );
  }

  return (
    <div
      data-testid="subscription-status"
      data-active="false"
      className={cn("flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-3 py-1.5", className)}
    >
      <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <button
        type="button"
        data-testid="subscription-status-text"
        onClick={onSubscribe}
        className="min-w-0 flex-1 cursor-pointer text-left text-[13px] font-medium leading-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {s.none}
      </button>
      <button
        type="button"
        data-testid="subscription-status-subscribe"
        aria-label={s.subscribeAria}
        onClick={onSubscribe}
        className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg bg-foreground px-2.5 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {s.subscribe}
      </button>
    </div>
  );
}
