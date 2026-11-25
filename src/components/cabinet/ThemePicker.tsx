import { forwardRef, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { THEME_CHOICES, useSiteTheme, type ThemeChoice } from "@/lib/theme";

/** «Тёмная» / «Светлая» / «Как в системе»: одна общая настройка темы для кабинета и чата. */
export const ThemePicker = forwardRef<
  HTMLButtonElement,
  { className?: string; choice?: ThemeChoice; onChoice?: (c: ThemeChoice) => void }
>(function ThemePicker({ className, choice: choiceProp, onChoice }, firstRef) {
  const T = useT().onboardingShell;
  const site = useSiteTheme();
  const choice = choiceProp ?? site.choice;
  const setChoice = onChoice ?? site.setChoice;
  const labels: Record<ThemeChoice, string> = {
    dark: T.themeDark,
    light: T.themeLight,
    system: T.themeSystem,
  };
  const icons: Record<ThemeChoice, ReactNode> = {
    dark: <Moon className="size-4" aria-hidden="true" />,
    light: <Sun className="size-4" aria-hidden="true" />,
    system: <Monitor className="size-4" aria-hidden="true" />,
  };
  return (
    <div
      role="radiogroup"
      aria-label={T.theme}
      className={cn("grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1", className)}
    >
      {THEME_CHOICES.map((c, i) => (
        <button
          key={c}
          ref={i === 0 ? firstRef : undefined}
          type="button"
          role="radio"
          aria-checked={choice === c}
          onClick={() => setChoice(c)}
          className={cn(
            "inline-flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center text-[12.5px] font-medium leading-tight transition-colors",
            choice === c
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {icons[c]}
          <span>{labels[c]}</span>
        </button>
      ))}
    </div>
  );
});
