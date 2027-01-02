import { lazy, Suspense, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { CreditsSummary } from "@/lib/credits";

const CreditTopupBlock = lazy(() =>
  import("./CreditTopupBlock").then((m) => ({ default: m.CreditTopupBlock })),
);

function fallback(en: boolean) {
  return (
    <p role="status" className="py-4 text-sm text-muted-foreground">
      {en ? "Loading credit packs..." : "Загружаю пакеты кредитов..."}
    </p>
  );
}

export function InlineCreditTopup({ className }: { className?: string }) {
  const { lang } = useLang();
  return (
    <div data-testid="inline-credit-topup" className={cn("mt-2 w-full min-w-0 max-w-[560px]", className)}>
      <Suspense fallback={fallback(lang === "en")}>
        <CreditTopupBlock compact className="mt-0" />
      </Suspense>
    </div>
  );
}

export function CreditTopupButton({
  children,
  className,
  testId = "credit-topup-open",
  initialCredits = null,
  primary = false,
}: {
  children?: ReactNode;
  className?: string;
  testId?: string;
  initialCredits?: CreditsSummary | null;
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { lang } = useLang();
  const en = lang === "en";
  return (
    <>
      <button
        type="button"
        data-testid={testId}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn(
          "inline-flex min-h-10 max-w-full cursor-pointer items-center justify-center rounded-full border border-border px-4 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          primary ? "bg-foreground text-background hover:opacity-90" : "bg-[var(--pill)] text-foreground hover:bg-accent",
          className,
        )}
      >
        {children ?? (en ? "Top up balance" : "Пополнить баланс")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <DialogContent
            data-testid="credit-topup-dialog"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-[min(calc(100vw-1.5rem),560px)] max-w-none gap-3 overflow-y-auto rounded-3xl border-border bg-card p-5 text-foreground sm:rounded-3xl"
          >
            <div className="pr-7">
              <DialogTitle className="text-[19px] font-semibold leading-tight">
                {en ? "Top up balance" : "Пополнение баланса"}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm text-muted-foreground">
                {en
                  ? "Choose a credit pack. You will then go to a one-time payment. No active subscription is required."
                  : "Выбери пакет кредитов, после этого откроется разовая оплата. Пополнить баланс можно и без активной подписки."}
              </DialogDescription>
            </div>
            <Suspense fallback={fallback(en)}>
              <CreditTopupBlock compact initialCredits={initialCredits} className="mt-0 border-0 p-0" />
            </Suspense>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
