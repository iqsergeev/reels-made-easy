import { OKI_COUNTER_FROM, OKI_INPUT_MAX } from "@/lib/oki-input";
import { cn } from "@/lib/utils";

/** Счётчик символов: молчит, пока до лимита далеко. */
export function CharCounter({ length, max = OKI_INPUT_MAX, className }: { length: number; max?: number; className?: string }) {
  if (length < OKI_COUNTER_FROM) return null;
  return (
    <span
      data-testid="char-counter"
      aria-live="polite"
      className={cn("text-[12px] tabular-nums", length >= max ? "font-semibold text-destructive" : "text-muted-foreground", className)}
    >
      {length} / {max}
    </span>
  );
}
