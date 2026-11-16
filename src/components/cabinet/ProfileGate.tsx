import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Короткая строка с кнопкой вместо блоков, переехавших в «Настройки профиля»:
 * в «Студии» и «Календаре» говорим, чего не хватает, и ведём к нужному разделу.
 */
export function ProfileGate({
  text,
  action,
  onAction,
  tone = "muted",
  className,
}: {
  text: string;
  action: string;
  onAction: () => void;
  /** accent — подсветка (тариф скоро закончится). */
  tone?: "muted" | "accent";
  className?: string;
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex max-w-[760px] flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        tone === "accent" ? "border-peach/60 bg-accent" : "border-border bg-card",
        className,
      )}
    >
      <span className="min-w-0">{text}</span>
      <Button
        variant={tone === "accent" ? "hero" : "outline"}
        size="sm"
        className="h-auto min-h-8 w-full min-w-0 max-w-full shrink-0 whitespace-normal px-3 py-1.5 leading-tight sm:w-auto"
        onClick={onAction}
      >
        {action}
        <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  );
}
