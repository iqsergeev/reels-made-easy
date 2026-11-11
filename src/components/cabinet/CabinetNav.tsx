import { cn } from "@/lib/utils";
import { reelWord } from "@/lib/cabinet-content";
import type { Screen } from "@/lib/cabinet-content";

const SECTIONS: { id: Screen; label: string }[] = [
  { id: "start", label: "Новая партия" },
  { id: "calendar", label: "Календарь" },
  { id: "settings", label: "Настройки" },
];

export function CabinetNav({
  screen,
  onGo,
  queueCount,
}: {
  screen: Screen;
  onGo: (s: Screen) => void;
  queueCount: number;
}) {
  return (
    <nav
      aria-label="Разделы кабинета"
      className="box-border flex w-full flex-col gap-1.5 border-b border-border px-4 py-6 lg:w-[270px] lg:shrink-0 lg:border-b-0 lg:border-r"
    >
      {SECTIONS.map((s) => {
        const active =
          screen === s.id || (s.id === "start" && (screen === "magic" || screen === "done"));
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onGo(s.id)}
            className={cn(
              "flex min-h-[48px] cursor-pointer items-center rounded-lg border px-4 text-left text-[15px] font-semibold transition-colors",
              active
                ? "border-peach bg-accent text-foreground"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        );
      })}

      <div className="mt-5 rounded-lg border border-border bg-stage p-4 shadow-card">
        <div className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
          Сейчас в работе
        </div>
        <div className="mt-2 font-display text-xl font-bold">{queueCount}</div>
        <div className="text-[13px] text-muted-foreground">{reelWord(queueCount)} в очереди</div>
      </div>
    </nav>
  );
}
