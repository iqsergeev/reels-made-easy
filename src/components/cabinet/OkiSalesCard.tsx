/**
 * Мягкая продажа от OKI (1.237): сообщение в ленте, а не баннер.
 * Шаги: предложение («Рассказать?») - после интереса честный разбор с кнопкой подписки - либо «Не сейчас» (пауза на дни).
 * Платным и тем, у кого тариф не проверился, карточка не показывается. Правила и тексты - lib/oki-sales.ts.
 */
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { OKI_AVATAR } from "@/lib/author-unpack";
import { getOkiSalesContext } from "@/lib/oki-sales.functions";
import { claimInitiative } from "@/lib/oki-initiative";
import {
  SALES_CHIPS,
  canShowSales,
  markInterest,
  markShown,
  parseSalesMemory,
  salesDetails,
  salesLater,
  salesStorageKey,
  salesTeaser,
  snoozeSales,
  type SalesContext,
  type SalesMemory,
  type SalesPoint,
} from "@/lib/oki-sales";

type Phase = "off" | "teaser" | "details" | "later";

const bubble =
  "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed text-foreground";

export function OkiSalesCard({
  point,
  onOpenSubscription,
  className,
  initialContext,
}: {
  point: SalesPoint;
  onOpenSubscription?: (() => void) | undefined;
  className?: string;
  /** Тесты: контекст без сервера. */
  initialContext?: SalesContext;
}) {
  const { lang } = useLang();
  const l = lang === "en" ? "en" : "ru";
  const chips = SALES_CHIPS[l];
  const load = useServerFn(getOkiSalesContext);
  const [ctx, setCtx] = useState<SalesContext | null>(initialContext ?? null);
  const [phase, setPhase] = useState<Phase>("off");
  const mem = useRef<{ key: string; value: SalesMemory } | null>(null);
  const decided = useRef(false);

  useEffect(() => {
    if (initialContext) return;
    let alive = true;
    void Promise.resolve()
      .then(() => load())
      .then((c) => {
        if (alive && c) setCtx(c);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Решаем один раз за жизнь карточки: показывать ли. Дальше смена точки (профиль -> сценарии) только меняет текст.
  useEffect(() => {
    if (!ctx || decided.current) return;
    decided.current = true;
    const key = salesStorageKey(ctx.userId);
    let stored: SalesMemory = parseSalesMemory(null);
    try {
      stored = parseSalesMemory(window.localStorage.getItem(key));
    } catch {
      // Приватный режим: память только на эту вкладку.
    }
    if (!canShowSales(ctx, stored, point, Date.now())) {
      mem.current = { key, value: stored };
      return;
    }
    // Не больше одной инициативы OKI за сессию: если уже был вопрос про обратную связь, про платное молчим.
    if (!claimInitiative(ctx.userId, "sales")) {
      mem.current = { key, value: stored };
      return;
    }
    const next = markShown(stored, point, Date.now());
    mem.current = { key, value: next };
    save(key, next);
    setPhase("teaser");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);

  if (!ctx || phase === "off") return null;

  const update = (fn: (m: SalesMemory) => SalesMemory) => {
    const cur = mem.current;
    if (!cur) return;
    const value = fn(cur.value);
    mem.current = { key: cur.key, value };
    save(cur.key, value);
  };

  const text =
    phase === "teaser"
      ? salesTeaser(point, ctx, l)
      : phase === "details"
        ? salesDetails(ctx, l)
        : salesLater(l);

  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="oki-sales" data-phase={phase} data-point={point}>
      <div className="flex min-w-0 items-end gap-2">
        <img
          src={OKI_AVATAR}
          alt="OKI"
          width={32}
          height={32}
          className="size-8 shrink-0 rounded-full border border-border object-cover"
        />
        <div className={cn(bubble, phase === "later" && "text-muted-foreground")} data-testid="oki-sales-text">
          {text}
        </div>
      </div>
      {phase === "teaser" && (
        <div className="flex min-w-0 flex-wrap gap-2 pl-10">
          <button
            type="button"
            data-testid="oki-sales-more"
            onClick={() => {
              update((m) => markInterest(m, Date.now()));
              setPhase("details");
            }}
            className="min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-opacity hover:opacity-90"
          >
            {chips.more}
          </button>
          <button
            type="button"
            data-testid="oki-sales-later"
            onClick={() => {
              update((m) => snoozeSales(m, Date.now()));
              setPhase("later");
            }}
            className="min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
          >
            {chips.later}
          </button>
        </div>
      )}
      {phase === "details" && (
        <div className="flex min-w-0 flex-wrap gap-2 pl-10">
          {onOpenSubscription && (
            <button
              type="button"
              data-testid="oki-sales-open"
              onClick={onOpenSubscription}
              className="min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-opacity hover:opacity-90"
            >
              {chips.open}
            </button>
          )}
          <button
            type="button"
            data-testid="oki-sales-notyet"
            onClick={() => {
              update((m) => snoozeSales(m, Date.now()));
              setPhase("later");
            }}
            className="min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
          >
            {chips.notYet}
          </button>
        </div>
      )}
    </div>
  );
}

function save(key: string, value: SalesMemory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Нет localStorage - предложение просто не запомнится.
  }
}
