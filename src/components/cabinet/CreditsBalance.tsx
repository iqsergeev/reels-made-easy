import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Gauge, History, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatCredits, remainingRatio, usedPercent, type CreditsSummary } from "@/lib/credits";
import { getMyCredits } from "@/lib/credits.functions";
import { creditsMinPrices, formatMinCredits, type CreditsMinPrices } from "@/lib/credits-min-prices";
import type { PublicCreditsPricingPayload } from "@/lib/credits-pricing-catalog";
import { CreditTopupBlock } from "./CreditTopupBlock";
import {
  getOkiChatActivitySnapshot,
  subscribeOkiChatActivity,
  updateLiveCredits,
} from "@/lib/oki-chat-activity";

/** Тонкая полоска остатка. */
function CreditsBar({ ratio, className }: { ratio: number; className?: string }) {
  return (
    <div
      className={cn("h-1 w-full overflow-hidden rounded-full bg-muted", className)}
      aria-hidden="true"
    >
      <div
        data-testid="credits-bar-fill"
        className="h-full rounded-full bg-foreground transition-[width] duration-300"
        style={{ width: `${Math.round(ratio * 1000) / 10}%` }}
      />
    </div>
  );
}

export type CreditsBalanceViewProps = {
  credits: CreditsSummary | null;
  error?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSubscription: () => void;
  /** Ссылка «История генераций» из окна баланса. */
  onOpenHistory?: (() => void) | undefined;
  className?: string | undefined;
  /** Минимальные цены из единой таблицы прайса. */
  minPrices?: CreditsMinPrices | null | undefined;
};

/** Строка «ИИ-лимит» внизу меню и окно баланса (без загрузки - для тестов и превью). */
export function CreditsBalanceView({
  credits,
  error,
  open,
  onOpenChange,
  onOpenSubscription,
  onOpenHistory,
  className,
  minPrices,
}: CreditsBalanceViewProps) {
  const t = useT();
  const [showTopup, setShowTopup] = useState(false);
  const { lang } = useLang();
  const s = t.credits;
  const left = credits ? formatCredits(credits.balance) : "-";
  const total = credits ? formatCredits(credits.allowance) : "-";
  const ratio = credits ? remainingRatio(credits.balance, credits.allowance) : 0;
  const pct = credits ? usedPercent(credits.balance, credits.allowance) : 0;
  const renew = credits
    ? new Date(credits.periodEnd).toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", {
        day: "numeric",
        month: "long",
      })
    : "";

  return (
    // Шторка на телефоне закрывается по любому нажатию кнопки в подвале меню. Окно баланса живёт внутри неё,
    // поэтому нажатия здесь дальше не пускаем - кроме кнопки подписки: она уводит на экран подписки и шторку закрывает.
    <div
      className={cn("min-w-0", className)}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest?.("[data-credits-go]")) e.stopPropagation();
      }}
    >
      <button
        type="button"
        data-testid="credits-row"
        onClick={() => onOpenChange(true)}
        aria-label={s.rowAria(left, total)}
        className="flex w-full cursor-pointer flex-col gap-1.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex w-full min-w-0 items-center gap-3 text-[14px] font-medium">
          <Gauge className="size-[18px] shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">{s.row}</span>
          <span
            data-testid="credits-row-value"
            className="ml-auto shrink-0 tabular-nums text-[13px] text-muted-foreground"
          >
            {credits ? (
              left
            ) : error ? (
              "-"
            ) : (
              <Loader2 className="size-3.5 animate-spin" aria-label={s.loading} />
            )}
          </span>
        </span>
        <CreditsBar ratio={ratio} />
      </button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-testid="credits-dialog"
          className="max-h-[90dvh] w-[min(calc(100vw-1.5rem),440px)] max-w-none gap-0 overflow-y-auto rounded-3xl border-border bg-card p-0 sm:rounded-3xl"
        >
          <div className="px-5 pb-4 pt-5">
            <DialogTitle className="pr-8 text-[19px] font-semibold leading-tight">
              {s.title}
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">
              {s.lead}
            </DialogDescription>
          </div>
          {credits ? (
            <div className="px-5 pb-5">
              <div className="rounded-2xl bg-muted/60 p-4">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span
                    data-testid="credits-balance"
                    className="text-[32px] font-semibold leading-none tabular-nums"
                  >
                    {left}
                  </span>
                  <span className="min-w-0 truncate text-sm text-muted-foreground">
                    {s.of} {total} {s.unit}
                  </span>
                </div>
                {onOpenHistory ? (
                  <button
                    type="button"
                    data-credits-go
                    data-testid="credits-history-link"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenHistory();
                    }}
                    className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <History className="size-3.5" aria-hidden="true" />
                    {s.historyLink}
                  </button>
                ) : null}
                <CreditsBar ratio={ratio} className="mt-3 h-1.5" />
                <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
                  <span data-testid="credits-used">{s.used(pct)}</span>
                  <span>{s.renews(renew)}</span>
                </div>
                {credits.topupBalance && credits.topupBalance > 0 ? (
                  <p
                    data-testid="credits-topup-note"
                    className="mt-2 text-[12px] text-muted-foreground"
                  >
                    Несгораемый запас: {formatCredits(credits.topupBalance)} - докупленные кредиты
                    не сгорают
                  </p>
                ) : null}
              </div>
              <p className="mt-4 text-[13px] font-medium text-muted-foreground">{s.pricingTitle}</p>
              <ul className="mt-2 grid grid-cols-2 gap-2" data-testid="credits-pricing">
                {s.pricingItems.map((item) => (
                  <li
                    key={item.id}
                    data-testid={`credits-price-${item.id}`}
                    className="min-w-0 rounded-2xl border border-border px-3 py-2.5"
                  >
                    <div className="truncate text-[13px] font-medium">{item.title}</div>
                    <div className="mt-0.5 truncate text-[15px] font-semibold leading-tight tabular-nums">
                      {(() => {
                        const min = minPrices?.[item.id as keyof CreditsMinPrices];
                        return typeof min === "number" ? formatMinCredits(min, lang) : "-";
                      })()}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                      {item.hint}
                    </div>
                  </li>
                ))}
              </ul>
              <p
                className="mt-3 text-[12px] leading-relaxed text-muted-foreground"
                data-testid="credits-pricing-note"
              >
                {s.pricingNote}
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                data-testid="credits-topup-toggle"
                className="mt-4 w-full"
                onClick={() => setShowTopup((v) => !v)}
              >
                {showTopup ? "Скрыть пакеты кредитов" : "Докупить кредиты"}
              </Button>
              {showTopup ? <CreditTopupBlock compact initialCredits={credits} /> : null}
              <Button
                type="button"
                size="lg"
                data-credits-go
                data-testid="credits-cta"
                className="mt-2.5 w-full"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSubscription();
                }}
              >
                {s.cta}
              </Button>
            </div>
          ) : (
            <div
              className="px-5 pb-6 text-sm text-muted-foreground"
              role={error ? "alert" : "status"}
            >
              {error ? s.loadError : s.loading}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Строка «ИИ-лимит» с загрузкой баланса этого пользователя. Обновляется в реальном времени и при открытии окна. */
export function CreditsBalance({
  onOpenSubscription,
  onOpenHistory,
  className,
}: {
  onOpenSubscription: () => void;
  onOpenHistory?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const [credits, setCredits] = useState<CreditsSummary | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [minPrices, setMinPrices] = useState<CreditsMinPrices | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/public/credits-pricing")
      .then((r) => (r.ok ? (r.json() as Promise<PublicCreditsPricingPayload>) : null))
      .then((payload) => {
        if (alive && payload) setMinPrices(creditsMinPrices(payload));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);
  const activity = useSyncExternalStore(
    subscribeOkiChatActivity,
    getOkiChatActivitySnapshot,
    getOkiChatActivitySnapshot,
  );
  const load = useCallback(() => {
    getMyCredits()
      .then((res) => {
        if (res.ok) {
          setCredits(res.credits);
          updateLiveCredits(res.credits);
          setError(false);
        } else setError(true);
      })
      .catch(() => setError(true));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const live = activity.liveCredits;
  const effectiveCredits: CreditsSummary | null = credits
    ? live
      ? {
          balance: live.balance,
          allowance:
            typeof live.allowance === "number" && live.allowance > 0
              ? live.allowance
              : credits.allowance,
          periodEnd: live.periodEnd ?? credits.periodEnd,
        }
      : credits
    : null;
  return (
    <CreditsBalanceView
      credits={effectiveCredits}
      minPrices={minPrices}
      error={error}
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) load();
      }}
      onOpenSubscription={onOpenSubscription}
      onOpenHistory={onOpenHistory}
      className={className}
    />
  );
}
