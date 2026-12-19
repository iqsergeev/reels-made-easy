/**
 * Стартовый экран бесплатной версии: лицо OKI, тёплое знакомство и мягкая карточка подписки.
 * Платным не показывается.
 */
import { OkiFace } from "./OkiFace";
import { OkiSalesCard } from "./OkiSalesCard";
import { FREE_LIMITS } from "@/lib/demo-limit";
import { LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";
import { cn } from "@/lib/utils";
import type { SalesContext } from "@/lib/oki-sales";

export const OKI_FREE_START_COPY = {
  title: "Привет, я OKI",
  lead: "Помогу собрать ролики из твоих коротких видео и подскажу следующий шаг. На бесплатной версии можно загрузить 5 подложек и пройти короткую базу знаний о тебе.",
  tools: "Сейчас открыты два инструмента: «Подложка + хук» и «Экспресс-распаковка». Остальные форматы откроются с подпиской.",
  basic: `«Базовый» - ${LAUNCH_SUBSCRIPTION_RUB.backings} в месяц`,
  full: `Полный пакет - ${LAUNCH_SUBSCRIPTION_RUB.full} в месяц`,
} as const;

export function remainingBackingsLabel(remaining: number, lang: "ru" | "en" = "ru"): string {
  const left = Math.max(0, remaining);
  if (lang === "en") return `${left} of ${FREE_LIMITS.backings} free backgrounds left`;
  return `осталось ${left} из ${FREE_LIMITS.backings}`;
}

export function OkiFreeStart({
  remaining,
  onOpenPlan,
  className,
  salesContext,
}: {
  remaining: number;
  onOpenPlan: () => void;
  className?: string;
  salesContext?: SalesContext;
}) {
  const exhausted = remaining <= 0;
  return (
    <section
      className={cn("max-w-[760px] space-y-4", className)}
      data-testid="oki-free-start"
    >
      <div className="flex min-w-0 items-end gap-3">
        <OkiFace state="idle" size={56} label="OKI" testId="oki-free-start-face" />
        <div className="min-w-0">
          <h1 className="text-[28px] leading-tight sm:text-[32px]">{OKI_FREE_START_COPY.title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-foreground">{OKI_FREE_START_COPY.lead}</p>
        </div>
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">{OKI_FREE_START_COPY.tools}</p>
      <p
        className="inline-flex rounded-full bg-[var(--pill)] px-3 py-1 text-[13px] font-medium text-foreground"
        data-testid="oki-free-remaining"
      >
        {remainingBackingsLabel(remaining)}
      </p>
      <p className="text-[13px] text-muted-foreground">
        {OKI_FREE_START_COPY.basic}. {OKI_FREE_START_COPY.full}.
      </p>
      <OkiSalesCard
        point={exhausted ? "limit" : "free-start"}
        onOpenSubscription={onOpenPlan}
        {...(salesContext ? { initialContext: salesContext } : {})}
      />
    </section>
  );
}
