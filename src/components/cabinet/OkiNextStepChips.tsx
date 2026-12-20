import type { OkiNextChip } from "@/lib/oki-next-steps";

/** Компактные чипы следующих шагов под последним ответом OKI. */
export function OkiNextStepChips({
  chips,
  disabled,
  label,
  onPick,
  className,
}: {
  chips: OkiNextChip[];
  disabled?: boolean;
  label: string;
  onPick: (chip: OkiNextChip) => void;
  className?: string;
}) {
  if (chips.length < 2) return null;
  return (
    <div
      className={`flex min-w-0 max-w-full flex-wrap gap-1.5 ${className ?? "pl-10"}`}
      role="group"
      aria-label={label}
      data-testid="oki-next-steps"
    >
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          data-next={chip.id}
          disabled={disabled}
          onClick={() => onPick(chip)}
          className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-[var(--border)] bg-[var(--pill)] px-3.5 py-1.5 text-left text-[14px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <span className="min-w-0 break-words">{chip.label}</span>
        </button>
      ))}
    </div>
  );
}
