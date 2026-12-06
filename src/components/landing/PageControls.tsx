import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Moon, Send, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useContent } from "@/lib/landing-content";
import { useSiteTheme } from "@/lib/theme";

/** Быстрый переключатель в шапке: тёмная ↔ светлая. «Как в системе» выбирается в настройках. */
/** Компактная «Начать бесплатно» на лендинге: примерно вдвое меньше прежней xl на всю ширину, тап-зона 44px. */
export const landingCtaClass =
  "mx-auto flex h-11 min-h-11 w-auto min-w-44 max-w-56 rounded-full px-5 text-sm font-semibold";

export const TELEGRAM_CHANNEL_URL = "https://t.me/x_reels";

/** Ссылка на канал в шапке: на телефоне только иконка, на широком экране - иконка и подпись. */
export function TelegramChannelLink() {
  const c = useContent();
  return (
    <Button
      asChild
      variant="outline"
      size="sm"
      className="size-8 shrink-0 rounded-full px-0 sm:h-8 sm:w-auto sm:px-3 sm:rounded-md"
    >
      <a
        href={TELEGRAM_CHANNEL_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={c.telegramChannelAria}
      >
        <Send aria-hidden="true" />
        <span className="sr-only sm:not-sr-only sm:ml-1.5">{c.telegramChannel}</span>
      </a>
    </Button>
  );
}

export function ThemeToggle() {
  const { theme, setChoice } = useSiteTheme();
  const c = useContent();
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

export function StickyPaymentButton() {
  const [hidden, setHidden] = useState(false);
  const c = useContent();

  useEffect(() => {
    const paymentButton = document.getElementById("form-payment-button");
    if (!paymentButton) return;
    const observer = new IntersectionObserver(
      ([entry]) => setHidden(entry?.isIntersecting ?? false),
      { rootMargin: "0px 0px -90px 0px", threshold: 0 },
    );
    observer.observe(paymentButton);
    return () => observer.disconnect();
  }, []);

  if (hidden) return null;
  return (
    <div className="sticky-payment-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pt-2 backdrop-blur-md">
      <Button asChild variant="hero" className={landingCtaClass}>
        <Link to="/register">{c.sticky}</Link>
      </Button>
    </div>
  );
}
