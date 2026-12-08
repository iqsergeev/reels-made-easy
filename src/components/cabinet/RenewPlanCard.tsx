import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { subscriptionPrice } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { formatPaidUntil } from "./SubscriptionUntil";
import { PriceTag } from "./PriceTag";
import { renewedUntil } from "@/lib/renew-month";

/**
 * МАКЕТ: «Продлить тариф» в «Оплате и подписке» - оплата ещё 30 дней в любой момент,
 * в том числе досрочно. Тот же стиль, что у плашки скидки 1.315: серая карточка, бледный «x»,
 * кнопка основного цвета темы.
 */
export function RenewPlanCard({
  expiresAt,
  onRenew,
  now,
  className,
}: {
  /** Текущий конец тарифа - показываем, до какой даты продлится. */
  expiresAt?: string | null | undefined;
  onRenew: () => void;
  /** Для скриншотов и тестов. */
  now?: Date | undefined;
  className?: string;
}) {
  const { lang } = useLang();
  const t = useT();
  const r = t.subscriptionPage.renewCard;
  const next = renewedUntil(expiresAt, now);
  return (
    <section
      data-testid="renew-plan-card"
      aria-label={r.button}
      className={cn(
        "relative isolate max-w-[720px] overflow-hidden rounded-2xl border border-border bg-card text-card-foreground",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-14 -right-4 -z-10 select-none font-display text-[220px] font-bold leading-none text-foreground/[0.06] sm:-right-2 sm:-top-8 sm:bottom-auto sm:text-[240px]"
      >
        x
      </span>
      <div className="flex min-w-0 flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-6">
        <div className="min-w-0">
          <p className="text-[20px] font-bold leading-[1.15] text-foreground sm:text-[22px]">
            {r.title}
          </p>
          <PriceTag
            price={subscriptionPrice(lang)}
            suffix={t.paywall.perMonth}
            size="sm"
            className="mt-2"
          />
          <p
            className="mt-2 text-[13px] leading-snug text-muted-foreground"
            data-testid="renew-plan-note"
          >
            {next ? r.noteUntil(formatPaidUntil(next, t.locale).replace(/\.$/, "")) : r.note}
          </p>
        </div>
        <button
          type="button"
          data-testid="renew-plan-button"
          onClick={onRenew}
          className="inline-flex h-12 w-full shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-7 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:w-auto"
        >
          {r.button}
        </button>
      </div>
    </section>
  );
}
