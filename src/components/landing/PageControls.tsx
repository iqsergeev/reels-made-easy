import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONTENT, useContent } from "@/lib/landing-content";
import { useLang, type Lang } from "@/lib/i18n";
import { useSiteTheme } from "@/lib/theme";

/** Быстрый переключатель в шапке: тёмная ↔ светлая. «Как в системе» выбирается в настройках. */
/** Компактная «Начать бесплатно» на лендинге: примерно вдвое меньше прежней xl на всю ширину, тап-зона 44px. */
export const landingCtaClass =
  "mx-auto flex h-11 min-h-11 w-auto min-w-44 max-w-56 rounded-full px-5 text-sm font-semibold";

export const TELEGRAM_CHANNEL_URL = "https://t.me/x_reels";

export function ThemeToggle({ lang }: { lang?: Lang } = {}) {
  const { theme, setChoice } = useSiteTheme();
  const preferredLang = useLang().lang;
  const c = CONTENT[lang ?? preferredLang];
  const light = theme === "light";
  const label = light ? c.themeDark : c.themeLight;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-8 shrink-0 rounded-full"
      aria-label={label}
      title={label}
      onClick={() => setChoice(light ? "dark" : "light")}
    >
      {light ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
    </Button>
  );
}

/** Основные CTA, при которых плавающая нижняя кнопка должна быть скрыта. */
export const LANDING_MAIN_CTA_IDS = ["hero-start-button", "form-payment-button"] as const;

/**
 * Плавающая «Начать бесплатно»: видна только когда основные кнопки (герой и финальный
 * экран) вне зоны видимости. По умолчанию скрыта, чтобы на первом экране и при SSR
 * не вспыхивала. Остаётся в разметке (opacity/transform), без скачка вёрстки.
 */
export function StickyPaymentButton() {
  const [visible, setVisible] = useState(false);
  const c = useContent();

  useEffect(() => {
    const targets = LANDING_MAIN_CTA_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );
    if (targets.length === 0) return;

    const inView = new Map<Element, boolean>();
    const sync = () => {
      setVisible([...inView.values()].every((hit) => !hit));
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) inView.set(entry.target, entry.isIntersecting);
        sync();
      },
      // Нижние 90px уже считаем зоной кнопки, чтобы плашка не накрывала финальный CTA.
      { root: null, rootMargin: "0px 0px -90px 0px", threshold: 0 },
    );
    for (const el of targets) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={
        visible
          ? "sticky-payment-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pt-2"
          : "sticky-payment-bar is-hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pt-2"
      }
      aria-hidden={!visible}
    >
      <Button asChild variant="hero" className={landingCtaClass}>
        <Link to="/register" tabIndex={visible ? undefined : -1}>
          {c.sticky}
        </Link>
      </Button>
    </div>
  );
}
