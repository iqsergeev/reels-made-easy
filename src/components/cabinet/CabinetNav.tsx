import { BarChart3, Library, MessageCircle, Wand2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Screen } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetQueue } from "@/lib/cabinet.functions";

/**
 * Вкладка «Студия» (в коде раньше «Reels», ещё раньше «Партия»). Её id в коде остаётся "start" — это экран загрузки,
 * на который ссылается роут кабинета; переименовывать его значит трогать весь роут.
 */
export const REELS_TAB = "start" satisfies Screen;

/** Экраны, которые относятся к вкладке «Студия»: загрузка, хуки, очередь, монтаж, готовые и охватные ролики. */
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

/** Пять разделов: «Чат» (онбординг-чат), «Студия» (сборка роликов), «Мой контент» (вкладки «Готовые ролики» и «Календарь»; id экрана - "calendar"), «Статистика»
 *  и «Профиль» (ниша, Instagram, тариф, рефералка). «Настройки аккаунта» не вкладка:
 *  их открывает меню аккаунта, а в панели при этом подсвечен «Профиль».
 *  Подписи — в словаре (t.nav[key]): одна и та же для меню и нижней панели. */
export const SECTIONS: {
  id: Screen;
  key: "chat" | "reels" | "library" | "stats";
  icon: LucideIcon;
}[] = [
  { id: "chat", key: "chat", icon: MessageCircle },
  { id: REELS_TAB, key: "reels", icon: Wand2 },
  { id: "calendar", key: "library", icon: Library },
  { id: "stats", key: "stats", icon: BarChart3 },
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
          {s.id === "chat" ? (
            <span
              data-nav-mark="chat"
              className="ml-auto shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-muted-foreground"
            >
              {t.nav.chatBeta}
            </span>
          ) : null}
        </button>
      ))}
    </nav>
  );
}

/** Нижняя панель — только на телефоне. Большим пальцем дотянуться проще,
 *  чем до меню наверху, поэтому разделы живут внизу экрана. */
/** Высота нижней панели без safe-area: кнопки 60px + верхняя граница 1px. К ней прижата плашка «Оформить подписку». */
export const TAB_BAR_HEIGHT_PX = 61;

export function CabinetTabBar({ screen, onGo, queue }: NavProps) {
  const t = useT();
  const count = inWork(queue);
  return (
    <nav
      aria-label={t.nav.sections}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* Разделы: держим их по центру, чтобы на планшете не разъезжались по краям. */}
      <div className="mx-auto flex h-[60px] max-w-[480px]">
        {SECTIONS.map((s) => {
          const active = isActive(s.id, screen);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onGo(s.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-[60px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 px-1 text-center text-[11px] font-semibold leading-tight transition-colors",
                active ? "text-brand" : "text-muted-foreground",
              )}
            >
              <span className="relative">
                <s.icon className="size-[22px]" aria-hidden="true" />
                {s.id === "chat" ? (
                  <span
                    data-nav-mark="chat"
                    className="absolute -right-4 -top-1.5 rounded-md border border-border bg-background px-0.5 py-px text-[8px] font-semibold leading-3 text-muted-foreground"
                  >
                    {t.nav.chatBeta}
                  </span>
                ) : null}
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
