import { lazy, Suspense, useState } from "react";
import { useLang } from "@/lib/i18n";

const OkiChatSubscriptionCard = lazy(() =>
  import("./OkiChatSubscriptionCard").then((m) => ({ default: m.OkiChatSubscriptionCard })),
);

/** В чате OKI: «Выбрать подписку» раскрывает обе подписки прямо в переписке, без перехода в другой раздел. */
export function InChatSubscriptionChoice({ currentTier = "free" }: { currentTier?: "free" | "basic" | "full" }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="in-chat-subscription-choice" className="mt-2 w-full min-w-0 max-w-[560px]">
      <button
        type="button"
        data-testid="in-chat-subscription-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-10 max-w-full cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] px-4 py-1.5 text-[13px] font-semibold text-foreground hover:bg-accent"
      >
        {open ? (en ? "Hide subscriptions" : "Скрыть подписки") : en ? "Choose a subscription" : "Выбрать подписку"}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <div className="mt-2">
            <OkiChatSubscriptionCard defaultPlan="backings" currentTier={currentTier} lang={en ? "en" : "ru"} />
          </div>
        </Suspense>
      ) : null}
    </div>
  );
}
