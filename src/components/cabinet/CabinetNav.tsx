import { CalendarDays, Wand2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Screen } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetQueue } from "@/lib/cabinet.functions";

/**
 * Вкладка «Студия» (в коде раньше «Reels», ещё раньше «Партия»). Её id в коде остаётся "start" — это экран загрузки,
 * на который ссылается роут кабинета; переименовывать его значит трогать весь роут.
 */
export const REELS_TAB = "start" satisfies Screen;

/** Экраны, которые относятся к вкладке «Студия»: загрузка, хуки, очередь, монтаж, готовые ролики и мемы. */
export function isReelsScreen(screen: Screen) {
  return (
    screen === REELS_TAB ||
    screen === "hooks" ||
    screen === "queued" ||
    screen === "magic" ||
    screen === "done" ||
    screen === "memes"
  );
}

/** «Настройки» в меню нет: они открываются кнопкой аккаунта вверху (и по ссылкам ?settings=).
 *  Подписи — в словаре (t.nav[key]): одна и та же для меню и нижней панели. */
const SECTIONS: { id: Screen; key: "reels" | "calendar"; icon: LucideIcon }[] = [
  { id: REELS_TAB, key: "reels", icon: Wand2 },
  { id: "calendar", key: "calendar", icon: CalendarDays },
];

/** «Студия» подсвечена и пока идёт монтаж, и когда ролики готовы. */
function isActive(section: Screen, screen: Screen) {
  if (section === screen) return true;
  return section === REELS_TAB && isReelsScreen(screen);
}

type NavProps = {
  screen: Screen;
  onGo: (s: Screen) => void;
  /** Реальные статусы партий из базы; null — ещё не загрузили. */
  queue: CabinetQueue | null;
};

/** Сколько партий сейчас в работе: в очереди и в монтаже. */
const inWork = (q: CabinetQueue | null) => (q ? q.queued + q.processing : 0);

/** Боковое меню — только на широком экране. */
export function CabinetNav({ screen, onGo }: NavProps) {
  const t = useT();
  return (
    <nav
      aria-label={t.nav.sections}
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
          {t.nav[s.key]}
        </button>
      ))}
    </nav>
  );
}

/** «Сейчас в работе»: статусы партий из базы. Показывается только во вкладке «Студия». */
export function QueueStatus({ queue }: { queue: CabinetQueue | null }) {
  const t = useT();
  return (
    <section
      aria-label={t.nav.inWorkTitle}
      className="mb-6 max-w-[820px] rounded-lg border border-border bg-stage p-4"
    >
      <div className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
        {t.nav.inWorkTitle}
      </div>
      {!queue ? (
        <div className="mt-2 text-[13px] text-muted-foreground">{t.nav.loading}</div>
      ) : inWork(queue) === 0 ? (
        <div className="mt-2 text-[13px] text-muted-foreground">
          {t.nav.queueEmpty}
          {queue.ready > 0 && t.nav.readyCount(queue.ready)}
        </div>
      ) : (
        <>
          <div className="mt-2 font-display text-xl font-bold">{inWork(queue)}</div>
          <div className="text-[13px] text-muted-foreground">
            {t.nav.batchesInWork(inWork(queue))}
          </div>
          <ul className="mt-2 space-y-0.5 text-[13px] text-muted-foreground">
            {queue.queued > 0 && <li>{t.nav.queued(queue.queued)}</li>}
            {queue.processing > 0 && <li>{t.nav.processing(queue.processing)}</li>}
            {queue.ready > 0 && <li>{t.nav.ready(queue.ready)}</li>}
          </ul>
        </>
      )}
    </section>
  );
}

/** Нижняя панель — только на телефоне. Большим пальцем дотянуться проще,
 *  чем до меню наверху, поэтому разделы живут внизу экрана. */
export function CabinetTabBar({ screen, onGo, queue }: NavProps) {
  const t = useT();
  const count = inWork(queue);
  return (
    <nav
      aria-label={t.nav.sections}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* Два раздела: держим их по центру, чтобы на планшете не разъезжались по краям. */}
      <div className="mx-auto flex max-w-[480px]">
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
                {s.id === REELS_TAB && count > 0 && (
                  <span className="absolute -right-3 -top-1.5 rounded-full bg-peach px-1.5 text-[10px] font-bold leading-4 text-peach-foreground">
                    {count}
                  </span>
                )}
              </span>
              {t.nav[s.key]}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
