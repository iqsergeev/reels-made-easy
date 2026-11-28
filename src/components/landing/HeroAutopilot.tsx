import { useEffect, useState } from "react";
import { useContent } from "@/lib/landing-content";
import { cn } from "@/lib/utils";

/**
 * Декоративный переключатель «Автопилот» в первом экране.
 * При заходе один раз показывает включение (если нет prefers-reduced-motion).
 * Клик только меняет вид: регистрация остаётся на кнопке «Начать бесплатно»,
 * чтобы переключатель вёл себя как переключатель, а не как скрытая ссылка.
 */
export function HeroAutopilot() {
  const c = useContent();
  const [on, setOn] = useState(true);
  const [intro, setIntro] = useState(true);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setIntro(false);
      return;
    }
    const end = window.setTimeout(() => setIntro(false), 700);
    return () => window.clearTimeout(end);
  }, []);

  const label = on ? c.heroToggleOn : c.heroToggleOff;

  return (
    <div className="hero-autopilot mx-auto mt-[clamp(1rem,3svh,1.75rem)] flex max-w-xl flex-col items-center px-1 sm:mt-8">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => {
          setIntro(false);
          setOn((v) => !v);
        }}
        className={cn(
          "inline-flex max-w-full min-h-11 cursor-pointer items-center gap-3 rounded-full border border-border bg-background/80 px-4 py-2 shadow-soft backdrop-blur-sm transition-colors",
          "hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <span className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {c.heroToggle}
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
              "block size-9 rounded-full bg-background shadow-md ease-out",
              intro && on
                ? "hero-autopilot-knob-intro"
                : cn(
                    "transition-transform duration-300",
                    on ? "translate-x-[1.75rem]" : "translate-x-0",
                  ),
            )}
          />
        </span>
      </button>
      <p className="mt-[clamp(0.75rem,2svh,1.25rem)] max-w-xl text-center text-base font-semibold leading-snug text-foreground sm:mt-5 sm:text-xl">
        {c.heroLead}
      </p>
      <p className="mt-2 max-w-xl text-center text-sm leading-relaxed text-muted-foreground sm:mt-3 sm:text-lg sm:leading-relaxed">
        {c.heroText}
      </p>
    </div>
  );
}
