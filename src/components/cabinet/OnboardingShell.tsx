import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronRight,
  Compass,
  CreditCard,
  Globe,
  MessageCircle,
  Monitor,
  Moon,
  Scissors,
  Share2,
  Sun,
  User,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { ONB_THEME_CHOICES, type OnbThemeChoice } from "@/lib/onboarding-theme";
import { AutopilotHeaderToggle } from "./AutopilotHeaderToggle";
import type { AutopilotPanelState } from "./AutopilotPanel";

/** Куда ведут пункты панелей чата: реальные разделы кабинета. */
export type OnbNavTarget = "calendar" | "cuts" | "profile" | "direction" | "socials" | "language";

/** Что кабинет даёт чату для панелей. В воронке нового пользователя ничего нет - пункты неактивны. */
export type OnbShellNav = {
  onNavigate?: ((target: OnbNavTarget) => void) | undefined;
  autopilot?:
    | {
        state: Pick<AutopilotPanelState, "enabled" | "available" | "waitingForPlan" | "busy">;
        onToggle: (enabled: boolean) => void;
        onOpen?: () => void;
        onOpenPlan?: () => void;
      }
    | undefined;
};

/** Три точки «печатает». Подпись для экранных дикторов остаётся текстом. */
export function TypingDots({ label }: { label: string }) {
  return (
    <div className="flex justify-start" role="status" aria-live="polite" data-testid="onb-typing">
      <div className="inline-flex items-center gap-2.5 rounded-2xl bg-muted px-3.5 py-3">
        <span className="onb-dots inline-flex items-center gap-1" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="text-[13px] text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

/**
 * Текст, который «печатается» по буквам. Полный текст всегда есть для экранных дикторов
 * (и для тестов), анимированная часть скрыта от них. animate=false - сразу целиком.
 */
export function Typewriter({ text, animate }: { text: string; animate: boolean }) {
  const [shown, setShown] = useState(animate ? 0 : text.length);
  useEffect(() => {
    if (!animate || prefersReducedMotion()) {
      setShown(text.length);
      return;
    }
    setShown(0);
    // Длинный текст печатаем быстрее: вся фраза не дольше ~1,2 с.
    const step = Math.max(1, Math.ceil(text.length / 70));
    const id = window.setInterval(() => {
      setShown((n) => {
        const next = Math.min(text.length, n + step);
        if (next >= text.length) window.clearInterval(id);
        return next;
      });
    }, 16);
    return () => window.clearInterval(id);
  }, [text, animate]);

  if (shown >= text.length) return <>{text}</>;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, shown)}
        <span className="onb-caret" />
      </span>
    </>
  );
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
}

function Row({
  icon,
  label,
  hint,
  value,
  onClick,
  active,
  trailing,
}: {
  icon: ReactNode;
  label: string;
  hint?: string | undefined;
  value?: string | undefined;
  onClick?: (() => void) | undefined;
  active?: boolean;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-foreground">
        {icon}
      </span>
      <span className={cn("min-w-0", value ? "shrink-0" : "flex-1")}>
        <span className="block text-[15px] font-medium leading-snug">{label}</span>
        {hint && (
          <span className="block text-[12px] leading-snug text-muted-foreground">{hint}</span>
        )}
      </span>
      {value && (
        <span className="min-w-0 flex-1 truncate text-right text-[13px] text-muted-foreground">
          {value}
        </span>
      )}
      {trailing}
      {onClick && !trailing && (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </>
  );
  const cls = cn(
    "flex w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left",
    active && "bg-muted/70",
    onClick && "cursor-pointer hover:bg-muted/60",
  );
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick}>
        {body}
      </button>
    );
  return (
    <div className={cls} aria-disabled={!active || undefined}>
      {body}
    </div>
  );
}

/** Слева выезжает «Боты и автоматизация». Ведёт только в настоящие разделы кабинета. */
export function BotsPanel({
  open,
  onClose,
  nav,
}: {
  open: boolean;
  onClose: () => void;
  nav: OnbShellNav;
}) {
  const T = useT().onboardingShell;
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEscape(open, onClose);
  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);
  if (!open) return null;
  const go = nav.onNavigate
    ? (target: OnbNavTarget) => () => {
        onClose();
        nav.onNavigate?.(target);
      }
    : null;
  const ap = nav.autopilot;
  return (
    <div className="fixed inset-0 z-[80]" data-testid="onb-bots-panel">
      <div className="onb-fade absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={T.menu}
        className="onb-slide-left absolute inset-y-0 left-0 flex w-[min(340px,86vw)] flex-col border-r border-border bg-background pt-[env(safe-area-inset-top)] text-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 pb-4 pt-5">
          <div className="min-w-0">
            <h2 className="font-sans text-[18px] font-semibold leading-tight">{T.menu}</h2>
            <p className="mt-1 text-[12px] text-muted-foreground">{T.menuLead}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={T.close}
            className="-mr-1 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <nav className="flex flex-col gap-1 overflow-y-auto p-2">
          <Row
            icon={<Zap className="size-4" aria-hidden="true" />}
            label={T.autopilot}
            hint={ap?.state.available ? T.autopilotHint : T.afterOnboarding}
            trailing={
              ap?.state.available ? (
                <AutopilotHeaderToggle
                  className="shrink-0 [&>button:not([role=switch])]:hidden [&>span]:hidden"
                  state={ap.state}
                  onToggle={ap.onToggle}
                  {...(ap.onOpen ? { onOpen: ap.onOpen } : {})}
                  {...(ap.onOpenPlan ? { onOpenPlan: ap.onOpenPlan } : {})}
                />
              ) : undefined
            }
          />
          <Row
            icon={<CalendarDays className="size-4" aria-hidden="true" />}
            label={T.schedule}
            hint={go ? T.scheduleHint : T.afterOnboarding}
            onClick={go?.("calendar")}
          />
          <Row
            icon={<MessageCircle className="size-4" aria-hidden="true" />}
            label={T.onboarding}
            hint={T.onboardingHint}
            active
          />
          <Row
            icon={<Scissors className="size-4" aria-hidden="true" />}
            label={T.cuts}
            hint={go ? T.cutsHint : T.afterOnboarding}
            onClick={go?.("cuts")}
          />
        </nav>
      </aside>
    </div>
  );
}

/** Снизу выезжают «Настройки»: тема чата и ссылки в разделы кабинета. */
export function SettingsSheet({
  open,
  onClose,
  nav,
  choice,
  onChoice,
  directionLabel,
  onOpenPlan,
}: {
  open: boolean;
  onClose: () => void;
  nav: OnbShellNav;
  choice: OnbThemeChoice;
  onChoice: (c: OnbThemeChoice) => void;
  directionLabel: string;
  onOpenPlan?: (() => void) | undefined;
}) {
  const T = useT().onboardingShell;
  const firstRef = useRef<HTMLButtonElement | null>(null);
  useEscape(open, onClose);
  useEffect(() => {
    if (open) firstRef.current?.focus();
  }, [open]);
  if (!open) return null;
  const go = nav.onNavigate
    ? (target: OnbNavTarget) => () => {
        onClose();
        nav.onNavigate?.(target);
      }
    : null;
  const labels: Record<OnbThemeChoice, string> = {
    dark: T.themeDark,
    light: T.themeLight,
    system: T.themeSystem,
  };
  const icons: Record<OnbThemeChoice, ReactNode> = {
    dark: <Moon className="size-4" aria-hidden="true" />,
    light: <Sun className="size-4" aria-hidden="true" />,
    system: <Monitor className="size-4" aria-hidden="true" />,
  };
  const later = go ? undefined : T.afterOnboarding;
  return (
    <div className="fixed inset-0 z-[80]" data-testid="onb-settings-sheet">
      <div className="onb-fade absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={T.settings}
        className="onb-slide-up absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-[560px] overflow-y-auto rounded-t-3xl border-t border-border bg-background px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 text-foreground shadow-2xl"
      >
        <div className="mx-auto mb-2 mt-1 h-1 w-10 rounded-full bg-border" aria-hidden="true" />
        <div className="flex items-center justify-between px-2 pb-3">
          <h2 className="font-sans text-[17px] font-semibold">{T.settings}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={T.close}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-2 pb-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {T.theme}
        </div>
        <div
          role="radiogroup"
          aria-label={T.theme}
          className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1"
        >
          {ONB_THEME_CHOICES.map((c, i) => (
            <button
              key={c}
              ref={i === 0 ? firstRef : undefined}
              type="button"
              role="radio"
              aria-checked={choice === c}
              onClick={() => onChoice(c)}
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

        <div className="overflow-hidden rounded-2xl border border-border">
          <Row
            icon={<User className="size-4" aria-hidden="true" />}
            label={T.profile}
            hint={later}
            onClick={go?.("profile")}
          />
          <Row
            icon={<Compass className="size-4" aria-hidden="true" />}
            label={T.direction}
            value={directionLabel || T.directionNotSet}
            onClick={go?.("direction")}
          />
          <Row
            icon={<Share2 className="size-4" aria-hidden="true" />}
            label={T.socials}
            hint={later}
            onClick={go?.("socials")}
          />
          <Row
            icon={<CreditCard className="size-4" aria-hidden="true" />}
            label={T.subscription}
            onClick={
              onOpenPlan
                ? () => {
                    onClose();
                    onOpenPlan();
                  }
                : undefined
            }
          />
          <Row
            icon={<Globe className="size-4" aria-hidden="true" />}
            label={T.language}
            value={T.languageValue}
            hint={later}
            onClick={go?.("language")}
          />
        </div>
      </div>
    </div>
  );
}
