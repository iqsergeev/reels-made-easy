import { useEffect, useState } from "react";
import { ArrowDown, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const [light, setLight] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("reels-theme");
      setLight(saved === "light");
      document.documentElement.dataset["theme"] = saved === "light" ? "light" : "dark";
    } catch {
      document.documentElement.dataset["theme"] = "dark";
    }
  }, []);

  const label = light ? "Включить тёмную тему" : "Включить светлую тему";
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => {
        const next = !light;
        setLight(next);
        document.documentElement.dataset["theme"] = next ? "light" : "dark";
        try { localStorage.setItem("reels-theme", next ? "light" : "dark"); } catch { /* Theme still works without storage. */ }
      }}
    >
      {light ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
    </Button>
  );
}

export function StickyPaymentButton() {
  return (
    <div className="sticky-payment-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pt-3 backdrop-blur-md">
      <Button asChild variant="hero" size="xl" className="mx-auto flex w-full max-w-md">
        <a href="#order-form"><ArrowDown aria-hidden="true" />Получить доступ 1 590 ₽</a>
      </Button>
    </div>
  );
}