import { useEffect, useState } from "react";
import { CalendarClock, Clapperboard, Lock, ScanSearch } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { DEMO_VIDEOS } from "@/lib/demo-limit";
import { getPayMethod } from "@/lib/lava-methods";
import { planLimitReason, requestOpenPlan, type PlanLimitReason } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";
import { OldPriceInline } from "./PriceTag";

const ICONS = [Clapperboard, CalendarClock, ScanSearch] as const;

/**
 * Карточка тарифа вместо красной ошибки: что не входит, что откроет подписка и кнопка к оплате.
 * Платёж не трогаем: кнопка ведёт на существующий экран «Подписка» с оплатой.
 */
export function PlanLimitCard({
  reason = "plan",
  onOpenPlan,
  className,
}: {
  reason?: PlanLimitReason;
  /** Открыть «Подписку». Без него - событие, которое слушает кабинет. */
  onOpenPlan?: (() => void) | undefined;
  className?: string;
}) {
  const t = useT();
  const { lang } = useLang();
  const p = t.planLimit;
  const price = getPayMethod(lang === "en" ? "card_foreign" : "card_ru").price.replace(/ /g, "\u00a0");
  const open = () => (onOpenPlan ? onOpenPlan() : void requestOpenPlan());
  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="plan-limit" data-reason={reason}>
      <p className="text-[15px] font-medium leading-snug text-foreground" data-testid="plan-limit-lead">
        {reason === "demo" ? p.leadDemo : reason === "hook" ? p.leadHook : reason === "express" ? p.leadExpress : p.leadPlan} <span className="text-muted-foreground">{p.leadSub}</span>
      </p>
      <section
        aria-label={p.aria}
        data-testid="plan-limit-card"
        className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="text-[18px] font-semibold leading-tight">{p.title}</h3>
            <span className="text-[14px] font-medium text-muted-foreground">
              <OldPriceInline price={price} className="text-[13px]" />
              {p.perMonth(price)}
            </span>
          </div>
          <ul className="mt-3 space-y-3">
            {p.items(DEMO_VIDEOS).map((item, i) => {
              const Icon = ICONS[i] ?? Clapperboard;
              return (
                <li key={item.title} className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 text-[14px] leading-snug">
                    <span className="block font-semibold">{item.title}</span>
                    <span className="block text-muted-foreground">{item.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <Button
            variant="hero"
            size="xl"
            className="mt-4 h-12 w-full"
            onClick={open}
            data-testid="plan-limit-pay"
          >
            {p.button}
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * Та же карточка подписки, но окном поверх экрана: открывается, когда без подписки сборка упёрлась в лимит,
 * чтобы было понятно - перед сборкой нужно оформить подписку. В карточке «Собери» больше не висит.
 */
export function PlanLimitDialog({
  error,
  force,
  onOpenPlan,
}: {
  error: string | null | undefined;
  /** Сервер прямо сказал «нужна оплата» (paymentRequired). */
  force?: boolean;
  onOpenPlan?: (() => void) | undefined;
}) {
  const t = useT();
  const reason = error ? (planLimitReason(error) ?? (force ? "plan" : null)) : null;
  const [open, setOpen] = useState(false);
  // Новый отказ снова открывает окно: перед каждым запросом сборки ошибка сбрасывается, поэтому повторный отказ - новое значение.
  useEffect(() => {
    setOpen(Boolean(reason));
  }, [reason, error]);
  if (!error) return null;
  // Обычная ошибка - не окно подписки: её по-прежнему показывает сам экран.
  if (!reason) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="max-h-[90dvh] w-[min(92vw,440px)] max-w-none overflow-y-auto rounded-2xl p-4 pt-10 sm:p-5 sm:pt-10"
        data-testid="plan-limit-dialog"
      >
        <DialogTitle className="flex min-w-0 items-center gap-2 pr-6 text-base font-semibold leading-snug">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          {t.planLimit.dialogTitle}
        </DialogTitle>
        <PlanLimitCard
          reason={reason}
          onOpenPlan={() => {
            setOpen(false);
            if (onOpenPlan) onOpenPlan();
            else void requestOpenPlan();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Вместо красной строки ошибки: отказ по тарифу - карточка, любая другая ошибка - как раньше.
 */
export function PlanErrorNote({
  error,
  className,
  onOpenPlan,
  force,
}: {
  error: string | null | undefined;
  className?: string;
  onOpenPlan?: (() => void) | undefined;
  /** Сервер прямо сказал «нужна оплата» (paymentRequired). */
  force?: boolean;
}) {
  if (!error) return null;
  const reason = planLimitReason(error) ?? (force ? "plan" : null);
  if (reason) return <PlanLimitCard reason={reason} onOpenPlan={onOpenPlan} className={cn("mt-4", className)} />;
  return (
    <p role="alert" className={cn("mt-4 text-sm text-destructive", className)}>
      {error}
    </p>
  );
}
