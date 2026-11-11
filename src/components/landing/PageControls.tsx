import { useEffect, useState } from "react";
import { ArrowDown, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useContent } from "@/lib/landing-content";

export function ThemeToggle() {
  const [light, setLight] = useState(true);
  const c = useContent();

  useEffect(() => {
    try {
      // Тёмная тема — фирменная, светлая включается вручную.
      const saved = localStorage.getItem("reels-theme");
      setLight(saved === "light");
      document.documentElement.dataset["theme"] = saved === "light" ? "light" : "dark";
    } catch {
      document.documentElement.dataset["theme"] = "dark";
    }
  }, []);

  const label = light ? c.themeDark : c.themeLight;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-8 shrink-0"
      aria-label={label}
      title={label}
      onClick={() => {
        const next = !light;
        setLight(next);
        document.documentElement.dataset["theme"] = next ? "light" : "dark";
        try {
          localStorage.setItem("reels-theme", next ? "light" : "dark");
        } catch {
          /* Theme still works without storage. */
        }
      }}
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
    <div className="sticky-payment-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pt-3 backdrop-blur-md">
      <Button asChild variant="hero" size="xl" className="mx-auto flex w-full max-w-md">
        <a href="#buy">
          <ArrowDown aria-hidden="true" />
          {c.sticky}
        </a>
      </Button>
    </div>
  );
}
