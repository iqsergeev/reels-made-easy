import { useState } from "react";
import { Sparkles, Check } from "lucide-react";
import { requestOpenPlan } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";

export type OverlayUpsellPlan = "demo" | "basic" | "full";

export function OkiOverlayUpsellCard({
  plan = "demo",
  autopilotOn = false,
  onOpenSubscription,
  onToggleAutopilot,
  className,
}: {
  plan?: OverlayUpsellPlan;
  autopilotOn?: boolean;
  onOpenSubscription?: (() => void) | undefined;
  onToggleAutopilot?: ((next: boolean) => Promise<void> | void) | undefined;
  className?: string;
}) {
  const [savingAutopilot, setSavingAutopilot] = useState(false);
  const [localAutopilot, setLocalAutopilot] = useState(autopilotOn);

  const openPlans = () => {
    if (onOpenSubscription) onOpenSubscription();
    else requestOpenPlan();
  };

  const toggleAutopilot = async () => {
    if (!onToggleAutopilot || savingAutopilot) return;
    const next = !localAutopilot;
    setSavingAutopilot(true);
    try {
      await onToggleAutopilot(next);
      setLocalAutopilot(next);
    } finally {
      setSavingAutopilot(false);
    }
  };

  return (
    <div
      data-testid="oki-overlay-upsell-card"
      className={cn(
        "min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 text-foreground",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--pill)] text-foreground">
          <Sparkles className="size-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold leading-snug">
            Хочешь, чтобы OKI сам делал такие ролики каждый день?
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Подписка снимает лимит на хранение подложек и включает ежедневное автосоздание по сценарному формату.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div
          data-testid="upsell-plan-basic"
          className={cn(
            "rounded-xl border p-3",
            plan === "basic" ? "border-foreground bg-muted/60" : "border-border bg-muted/30",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Базовый</span>
            <span className="text-xs font-medium text-muted-foreground">1 690 ₽/мес</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            3 автосоздания в день и хранение подложек без лимита.
          </p>
        </div>

        <div
          data-testid="upsell-plan-full"
          className={cn(
            "rounded-xl border p-3",
            plan === "full" ? "border-foreground bg-muted/60" : "border-border bg-muted/30",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Полный доступ</span>
            <span className="text-xs font-medium text-muted-foreground">4 990 ₽/мес</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            10 автосозданий в день (на «Базовом» - 3) и полный автопилот с автовыкладкой в соцсети через «Медиаплан».
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {plan !== "full" ? (
          <button
            type="button"
            onClick={openPlans}
            data-testid="oki-overlay-upsell-cta"
            className="min-h-10 cursor-pointer rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
          >
            {plan === "basic" ? "Перейти на Полный доступ" : "Выбрать подписку"}
          </button>
        ) : (
          <button
            type="button"
            disabled={savingAutopilot}
            onClick={() => void toggleAutopilot()}
            data-testid="oki-overlay-autopilot-toggle"
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors disabled:opacity-50",
              localAutopilot
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-[var(--pill)] text-foreground hover:border-foreground/50",
            )}
          >
            {localAutopilot && <Check className="size-3.5" aria-hidden="true" />}
            {localAutopilot ? "Автопилот включён" : "Включить автопилот"}
          </button>
        )}
      </div>
    </div>
  );
}
