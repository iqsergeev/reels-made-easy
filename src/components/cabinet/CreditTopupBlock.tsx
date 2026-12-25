import { useEffect, useState } from "react";
import { Coins, History, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCredits, type CreditsSummary } from "@/lib/credits";
import {
  CREDIT_TOPUP_PACKS,
  formatRubPerCredit,
  formatRubPrice,
  type CreditTopupPack,
  type CreditTopupPackId,
} from "@/lib/credit-topups";
import {
  createCreditTopupCheckout,
  getCreditTopupStatus,
  type CreditTopupPackView,
} from "@/lib/credit-topups.functions";
import { checkoutPaymentUrl } from "./SubscriptionScreen";
import { requestGenerationHistory } from "@/lib/generation-history-nav";
import { useT } from "@/lib/cabinet-i18n";

export type CreditTopupBlockProps = {
  /** Компактный вид (например, внутри окна баланса кредитов). */
  compact?: boolean;
  /** Предзагруженный баланс (для мгновенного показа и тестов). */
  initialCredits?: CreditsSummary | null;
  /** Предзагруженный список пакетов (для тестов). */
  initialPacks?: CreditTopupPackView[] | null;
  /** Отключить автоматический запрос статуса (для изолированных unit-тестов). */
  skipFetch?: boolean;
  className?: string;
};

const DEFAULT_PACKS: CreditTopupPackView[] = CREDIT_TOPUP_PACKS.map((p: CreditTopupPack) => ({
  ...p,
  available: true,
}));

/**
 * Блок докупки несгораемых пакетов кредитов (500 / 1 000 / 2 500 / 5 000 / 10 000).
 * Строгий монохром xReels, без перехода на другие вкладки кабинета.
 */
export function CreditTopupBlock({
  compact = false,
  initialCredits = null,
  initialPacks = null,
  skipFetch = false,
  className,
}: CreditTopupBlockProps) {
  const t = useT();
  const [credits, setCredits] = useState<CreditsSummary | null>(initialCredits);
  const [packs, setPacks] = useState<CreditTopupPackView[]>(initialPacks ?? DEFAULT_PACKS);
  const [busyPackId, setBusyPackId] = useState<CreditTopupPackId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialCredits) setCredits(initialCredits);
  }, [initialCredits]);

  useEffect(() => {
    if (skipFetch) return;
    let alive = true;
    getCreditTopupStatus()
      .then((res) => {
        if (!alive || !res.ok) return;
        setCredits(res.credits);
        setPacks(res.packs);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [skipFetch]);

  const topupBalance = credits?.topupBalance ?? 0;
  const anyAvailable = packs.some((p) => p.available);

  async function handleBuy(pack: CreditTopupPackView) {
    if (busyPackId) return;
    setNotice(null);
    if (!pack.available) {
      setNotice("Оплата пакетов скоро откроется");
      return;
    }
    setBusyPackId(pack.id);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "https://xreels.one";
      const res = await createCreditTopupCheckout({
        data: { packId: pack.id, origin },
      });
      if (res.ok) {
        const url = checkoutPaymentUrl(res.paymentUrl);
        if (url && typeof window !== "undefined") {
          window.location.assign(url);
          return;
        }
        setNotice("Не получилось открыть страницу оплаты. Попробуй ещё раз чуть позже");
      } else if (res.reason === "not_configured") {
        setNotice("Оплата пакетов скоро откроется");
      } else {
        setNotice(res.error || "Не получилось открыть оплату. Попробуй ещё раз чуть позже");
      }
    } catch {
      setNotice("Не получилось открыть оплату. Попробуй ещё раз чуть позже");
    } finally {
      setBusyPackId(null);
    }
  }

  return (
    <section
      data-testid="credit-topup-block"
      aria-label="Докупить кредиты"
      className={cn(
        compact
          ? "mt-4 rounded-2xl border border-border bg-card p-3.5"
          : "mb-8 mt-6 max-w-[720px] rounded-2xl border border-border bg-card p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            <Coins className="size-4 shrink-0 text-foreground" aria-hidden="true" />
            <span>Докупить кредиты</span>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            Докупленные кредиты не сгорают - сначала тратятся месячные по подписке, потом запас.
          </p>
        </div>
        {credits ? (
          <div
            data-testid="credit-topup-balance"
            className="shrink-0 rounded-xl border border-border bg-muted/60 px-3 py-1.5 text-right"
          >
            <div className="text-[11px] text-muted-foreground">Доступно сейчас</div>
            <div className="text-[14px] font-semibold tabular-nums text-foreground">
              {formatCredits(credits.balance)} кредитов
            </div>
            {topupBalance > 0 ? (
              <div
                data-testid="credit-topup-reserve"
                className="text-[11px] tabular-nums text-muted-foreground"
              >
                Несгораемых: {formatCredits(topupBalance)}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {!compact ? (
        <button
          type="button"
          data-testid="billing-history-link"
          onClick={requestGenerationHistory}
          className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <History className="size-3.5" aria-hidden="true" />
          {t.generationHistory.link}
        </button>
      ) : null}

      <div
        className={cn(
          "mt-3.5 grid gap-2.5",
          compact ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2",
        )}
      >
        {packs.map((pack, idx) => {
          const isBusy = busyPackId === pack.id;
          const isWide = idx === packs.length - 1 && packs.length % 2 === 1;
          return (
            <button
              key={pack.id}
              type="button"
              data-testid={`credit-topup-pack-${pack.id}`}
              disabled={busyPackId !== null}
              onClick={() => void handleBuy(pack)}
              className={cn(
                "group flex min-w-0 cursor-pointer flex-col items-start justify-between rounded-xl border border-border bg-background p-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-70",
                isWide && (compact ? "col-span-2" : "sm:col-span-2"),
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[15px] font-semibold tabular-nums text-foreground">
                  {formatCredits(pack.credits)} кредитов
                </span>
                {pack.badge ? (
                  <span
                    data-testid={`credit-topup-badge-${pack.id}`}
                    className="inline-flex shrink-0 items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium leading-none text-foreground"
                  >
                    {pack.badge}
                  </span>
                ) : null}
              </div>
              <div className="mt-2 flex w-full items-baseline justify-between gap-2">
                <span className="text-[16px] font-semibold tabular-nums text-foreground">
                  {formatRubPrice(pack.priceRub)}
                </span>
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {isBusy ? (
                    <span className="inline-flex items-center gap-1 text-foreground">
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      Открываем...
                    </span>
                  ) : (
                    formatRubPerCredit(pack.pricePerCreditRub)
                  )}
                </span>
              </div>
              {pack.available ? (
                <span
                  data-testid={"credit-topup-buy-" + pack.id}
                  className="mt-2.5 inline-flex w-full items-center justify-center rounded-lg border border-border bg-foreground px-3 py-1.5 text-[13px] font-semibold text-background"
                >
                  Купить за {formatRubPrice(pack.priceRub)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {!anyAvailable && !notice ? (
        <p
          data-testid="credit-topup-soon"
          className="mt-3 rounded-xl border border-border bg-muted/60 px-3 py-2 text-[12px] text-muted-foreground"
        >
          Оплата пакетов скоро откроется
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          data-testid="credit-topup-notice"
          className="mt-3 rounded-xl border border-border bg-muted/60 px-3 py-2 text-[12px] text-muted-foreground"
        >
          {notice}
        </p>
      ) : null}
    </section>
  );
}
