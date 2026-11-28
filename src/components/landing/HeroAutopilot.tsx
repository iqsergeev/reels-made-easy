import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useContent } from "@/lib/landing-content";
import { cn } from "@/lib/utils";

/**
 * Переключатель «Автопилот» в первом экране: при заходе один раз показывает
 * включение (если нет prefers-reduced-motion). По нажатию ведёт на /login -
 * тот же маршрут, что и «Войти» в шапке: если сессия уже есть, форма входа
 * сама отправит в кабинет.
 */
export function HeroAutopilot() {
  const c = useContent();
  const navigate = useNavigate();
  const [on, setOn] = useState(true);
  const [intro, setIntro] = useState(true);
  const going = useRef(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setIntro(false);
      return;
    }
    const end = window.setTimeout(() => setIntro(false), 700);
    return () => window.clearTimeout(end);
  }, []);
  return (
    <div className="hero-autopilot mx-auto mt-[clamp(1rem,3svh,1.75rem)] flex max-w-xl flex-col items-center px-1 sm:mt-8">
      <Link
        to="/login"
        aria-label={c.heroToggleGo}
        className={cn(
          "inline-flex max-w-full min-h-11 cursor-pointer items-center gap-3 rounded-full border border-border bg-background/80 px-4 py-2 shadow-soft backdrop-blur-sm transition-colors",
          "hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          if (going.current) {
            e.preventDefault();
            return;
          }
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (reduce) {
            going.current = true;
            return;
          }
          e.preventDefault();
          going.current = true;
          setIntro(false);
          setOn(false);
          window.setTimeout(() => {
            setOn(true);
            void navigate({ to: "/login" });
          }, 280);
        }}
      >
        <span className="shrink-0 whitespace-nowrap text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {c.heroToggleOffLabel}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-11 w-[4.75rem] shrink-0 items-center rounded-full p-1 transition-colors duration-300",
            on ? "bg-foreground" : "bg-muted",
          )}
        >
          <span
            className={cn(
              "hero-autopilot-knob block size-9 rounded-full bg-background shadow-md ease-out",
              intro && on
                ? "hero-autopilot-knob-intro"
                : on
                  ? "hero-autopilot-knob-on"
                  : "translate-x-0 transition-[translate] duration-300",
            )}
          />
        </span>
        <span className="shrink-0 whitespace-nowrap text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {c.heroToggleOnLabel}
        </span>
      </Link>
      <p className="mt-[clamp(0.75rem,2svh,1.25rem)] max-w-xl text-center text-base font-semibold leading-snug text-foreground sm:mt-5 sm:text-xl">
        {c.heroLead}
      </p>
      <p className="mt-2 max-w-xl text-center text-sm leading-relaxed text-muted-foreground sm:mt-3 sm:text-lg sm:leading-relaxed">
        {c.heroText}
      </p>
      <p className="mt-2 max-w-xl text-center text-sm leading-relaxed text-muted-foreground sm:mt-3 sm:text-lg sm:leading-relaxed">
        {c.heroAfter}
      </p>
    </div>
  );
}
