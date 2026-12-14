import { cn } from "@/lib/utils";

/**
 * Лампочка автопилота: зелёная с мягкой пульсацией - включён, серая - выключен.
 * Только зелёный и серый, без акцентных цветов. Пульсация выключается при «уменьшить движение».
 */
export function AutopilotDot({ on, className }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="autopilot-dot"
      data-on={on ? "true" : "false"}
      className={cn("relative inline-flex size-2.5 shrink-0", className)}
    >
      {on ? (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 [animation-duration:2s] motion-reduce:hidden" />
      ) : null}
      <span className={cn("relative inline-flex size-2.5 rounded-full", on ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-500")} />
    </span>
  );
}
