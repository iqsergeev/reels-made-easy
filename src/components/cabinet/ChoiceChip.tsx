import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

/** Кнопка выбора: направление, период, обращение. */
export function ChoiceChip({
  active,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={active}
      className={cn(
        "cursor-pointer rounded-lg border-2 px-4 text-left text-[15px] font-semibold transition-colors",
        active
          ? "border-peach bg-accent text-foreground"
          : "border-border bg-card text-muted-foreground hover:border-input hover:text-foreground",
        className,
      )}
    />
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-extrabold uppercase tracking-wide text-brand">{children}</div>
  );
}

export function Lead({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 max-w-[640px] text-muted-foreground">{children}</p>;
}
