import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/i18n";
import { formatCredits } from "@/lib/credits";
import { CreditTopupBlock } from "./CreditTopupBlock";
import { INSUFFICIENT_CREDITS_EVENT } from "@/lib/credits-sync";
import { useLiveCreditsBalance } from "./CabinetBillingBar";

/**
 * Понятный выбор, когда кредитов не хватает: пополнить кредиты или выбрать подписку.
 * Окно поверх текущего экрана - проект, исходники, промпт и настройки остаются на месте.
 */
export function InsufficientCreditsDialog({
  subscribed,
  onPickSubscription,
}: {
  subscribed: boolean;
  onPickSubscription: () => void;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  const [showPacks, setShowPacks] = useState(false);
  const balance = useLiveCreditsBalance();

  useEffect(() => {
    let last = 0;
    const onLow = () => window.setTimeout(() => {
      const now = Date.now();
      if (now - last < 1500) return;
      last = now;
      // В чате OKI выбор уже показан прямо в переписке - второе окно поверх не открываем.
      if (document.querySelector('[data-testid="inline-credit-topup"], [data-testid="in-chat-subscription-choice"]')) return;
      setShowPacks(false);
      setOpen(true);
    }, 700);
    window.addEventListener(INSUFFICIENT_CREDITS_EVENT, onLow);
    return () => window.removeEventListener(INSUFFICIENT_CREDITS_EVENT, onLow);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {open ? (
        <DialogContent
          data-testid="insufficient-credits-dialog"
          className="max-h-[90dvh] w-[min(calc(100vw-1.5rem),480px)] max-w-none gap-3 overflow-y-auto overflow-x-hidden rounded-3xl border-border bg-card p-5 text-foreground sm:rounded-3xl"
        >
          <div className="pr-7">
            <DialogTitle className="text-[19px] font-semibold leading-tight">
              {en ? "Not enough credits" : "Не хватает кредитов"}
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">
              {balance !== null
                ? (en ? "Available now: " : "Сейчас доступно: ") + formatCredits(balance) + (en ? " credits. " : " кр. ")
                : ""}
              {en
                ? "Top up credits or choose a subscription. Your project, files, prompt and settings stay as they are."
                : "Пополни кредиты или выбери подписку. Проект, исходники, промпт и настройки сохранятся."}
            </DialogDescription>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="insufficient-topup"
              onClick={() => setShowPacks((v) => !v)}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-foreground px-4 py-2 text-[14px] font-semibold text-background hover:opacity-90"
            >
              {en ? "Top up credits" : "Пополнить кредиты"}
            </button>
            <button
              type="button"
              data-testid="insufficient-subscription"
              onClick={() => {
                setOpen(false);
                onPickSubscription();
              }}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-border bg-[var(--pill)] px-4 py-2 text-[14px] font-semibold text-foreground hover:bg-accent"
            >
              {subscribed ? (en ? "My subscription" : "Моя подписка") : en ? "Choose a subscription" : "Выбрать подписку"}
            </button>
          </div>
          {showPacks ? (
            <div data-testid="insufficient-packs" className="min-w-0">
              <CreditTopupBlock compact className="mt-0" />
            </div>
          ) : null}
          <button
            type="button"
            data-testid="insufficient-back"
            onClick={() => setOpen(false)}
            className="mx-auto cursor-pointer text-[13px] text-muted-foreground underline-offset-4 hover:underline"
          >
            {en ? "Back to my project" : "Вернуться к проекту"}
          </button>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
