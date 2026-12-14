import { BadgeCheck, CircleDashed } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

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
 * Статус подписки в меню, рядом с «ИИ-лимитом»: «Подписка активна до 14.01» или «Без подписки» и кнопка «Оформить».
 * Кнопка ведёт в «Оплату и подписку». Только цвета темы, без акцентных.
 */
export function SubscriptionStatus({
  active,
  expiresAt,
  onSubscribe,
  className,
}: {
  active: boolean;
  expiresAt?: string | null;
  onSubscribe: () => void;
  className?: string;
}) {
  const t = useT();
  const s = t.subStatus;
  return (
    <div
      data-testid="subscription-status"
      data-active={active ? "true" : "false"}
      className={"flex min-h-10 min-w-0 items-center gap-3 rounded-xl px-3 py-1.5 " + (className ?? "")}
    >
      {active ? (
        <BadgeCheck className="size-[18px] shrink-0" aria-hidden="true" />
      ) : (
        <CircleDashed className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span
        data-testid="subscription-status-text"
        className={"min-w-0 flex-1 truncate text-[14px] font-medium " + (active ? "" : "text-muted-foreground")}
      >
        {active ? s.active(formatSubscriptionEnd(expiresAt)) : s.none}
      </span>
      {!active && (
        <button
          type="button"
          data-testid="subscription-status-subscribe"
          aria-label={s.subscribeAria}
          onClick={onSubscribe}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg bg-foreground px-3 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {s.subscribe}
        </button>
      )}
    </div>
  );
}
