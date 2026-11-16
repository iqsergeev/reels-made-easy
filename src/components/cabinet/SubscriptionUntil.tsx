import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { CALENDAR_TIME_ZONE } from "@/lib/calendar-slots";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";
import { cn } from "@/lib/utils";

/** Дата окончания тарифа по Москве: «16 декабря 2026». */
export function formatPaidUntil(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: CALENDAR_TIME_ZONE,
  });
}

/**
 * «Тариф действует до …» для платных. За пять дней до конца строка подсвечивается
 * и появляется «Продлить» — существующая оплата подписки.
 */
export function SubscriptionUntil({
  expiresAt,
  onRenew,
  now,
  className,
}: {
  expiresAt: string;
  onRenew?: (() => void) | undefined;
  /** Для скриншотов и тестов; по умолчанию текущий момент. */
  now?: Date | undefined;
  className?: string;
}) {
  const t = useT();
  const at = (now ?? new Date()).getTime();
  const soon = subscriptionRenewSoon(expiresAt, at);
  const label = t.autopost.paidUntil(formatPaidUntil(expiresAt, t.locale));

  if (!soon) return <p className={cn("text-[13px] text-muted-foreground", className)}>{label}</p>;

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-peach/60 bg-accent px-4 py-3 text-sm",
        className,
      )}
    >
      <div>
        <div className="font-semibold">{label}</div>
        <div className="text-[13px] text-muted-foreground">
          {t.autopost.daysLeft(subscriptionDaysLeft(expiresAt, at))}
        </div>
      </div>
      {onRenew && (
        <Button variant="hero" size="sm" onClick={onRenew}>
          {t.autopost.renew}
        </Button>
      )}
    </div>
  );
}
