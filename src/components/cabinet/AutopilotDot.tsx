import { cn } from "@/lib/utils";

/**
 * Лампочка автопилота: зелёная с мягкой пульсацией - включён и запас есть,
 * жёлтая (amber) - включён, но не хватает подложек или контента, серая - выключен.
 * Пульсация выключается при «уменьшить движение».
 */
export function AutopilotDot({
  on,
  warning = false,
  className,
}: {
  on: boolean;
  warning?: boolean;
  className?: string;
}) {
  const isWarning = on && warning;
  return (
    <span
      aria-hidden="true"
      data-testid="autopilot-dot"
      data-on={on ? "true" : "false"}
      data-warning={isWarning ? "true" : "false"}
      className={cn("relative inline-flex size-2.5 shrink-0", className)}
    >
      {on ? (
        <span
          className={cn(
            "absolute inline-flex size-full animate-ping rounded-full opacity-60 [animation-duration:2s] motion-reduce:hidden",
            isWarning ? "bg-amber-400" : "bg-emerald-500",
          )}
        />
      ) : null}
      <span
        className={cn(
          "relative inline-flex size-2.5 rounded-full",
          isWarning ? "bg-amber-400" : on ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-500",
        )}
      />
    </span>
  );
}
