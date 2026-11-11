import { CalendarDays, Laugh, Settings, Wand2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { reelWord, type Screen } from "@/lib/cabinet-content";

const SECTIONS: { id: Screen; label: string; short: string; icon: LucideIcon }[] = [
  { id: "start", label: "Новая партия", short: "Партия", icon: Wand2 },
  { id: "memes", label: "Мемы", short: "Мемы", icon: Laugh },
  { id: "calendar", label: "Календарь", short: "Календарь", icon: CalendarDays },
  { id: "settings", label: "Настройки", short: "Настройки", icon: Settings },
];

/** «Новая партия» подсвечена и пока идёт монтаж, и когда партия готова. */
function isActive(section: Screen, screen: Screen) {
  if (section === screen) return true;
  return section === "start" && (screen === "queued" || screen === "magic" || screen === "done");
}

type NavProps = { screen: Screen; onGo: (s: Screen) => void; queueCount: number };

/** Боковое меню — только на широком экране. */
export function CabinetNav({ screen, onGo, queueCount }: NavProps) {
  return (
    <nav
      aria-label="Разделы кабинета"
      className="box-border hidden w-[270px] shrink-0 flex-col gap-1.5 border-r border-border px-4 py-6 lg:flex"
    >
      {SECTIONS.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onGo(s.id)}
          className={cn(
            "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg border px-4 text-left text-[15px] font-semibold transition-colors",
            isActive(s.id, screen)
              ? "border-peach bg-accent text-foreground"
              : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
          )}
        >
          <s.icon className="size-[18px]" aria-hidden="true" />
          {s.label}
        </button>
      ))}

      <div className="mt-5 rounded-lg border border-border bg-stage p-4">
        <div className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
          Сейчас в работе
        </div>
        <div className="mt-2 font-display text-xl font-bold">{queueCount}</div>
        <div className="text-[13px] text-muted-foreground">{reelWord(queueCount)} в очереди</div>
      </div>
    </nav>
  );
}

/** Нижняя панель — только на телефоне. Большим пальцем дотянуться проще,
 *  чем до меню наверху, поэтому разделы живут внизу экрана. */
export function CabinetTabBar({ screen, onGo, queueCount }: NavProps) {
  return (
    <nav
      aria-label="Разделы кабинета"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex">
        {SECTIONS.map((s) => {
          const active = isActive(s.id, screen);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onGo(s.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[60px] flex-1 cursor-pointer flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors",
                active ? "text-brand" : "text-muted-foreground",
              )}
            >
              <span className="relative">
                <s.icon className="size-[22px]" aria-hidden="true" />
                {s.id === "start" && queueCount > 0 && (
                  <span className="absolute -right-3 -top-1.5 rounded-full bg-peach px-1.5 text-[10px] font-bold leading-4 text-peach-foreground">
                    {queueCount}
                  </span>
                )}
              </span>
              {s.short}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
