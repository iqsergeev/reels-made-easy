import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CREDIT_COSTS } from "@/lib/credits";
import { plural } from "@/lib/cabinet-content";

/** Текст заглушки «Разбора аккаунта» без подписки (как у конкурентов-аналитиков): тратит кредиты, доступно по подписке. */
export const ANALYSIS_PAYWALL_TITLE = "Разбор аккаунта - по подписке";
export function analysisPaywallText(): string {
  const n = CREDIT_COSTS.analysis;
  return (
    "Разбор аккаунта тратит кредиты - " + n + " " + plural(n, "кредит", "кредита", "кредитов") +
    " за разбор - и доступен по подписке. Оформи подписку - и я разберу твой аккаунт: рилсы, просмотры, аудиторию и соберу бренд-профиль."
  );
}

/** Карточка заглушки: внутри раздела и в окне. */
export function AnalysisPaywallCard({ onSubscribe }: { onSubscribe: () => void }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5" data-testid="analysis-locked">
      <div className="flex items-center gap-2 text-[17px] font-semibold">
        <Lock className="size-5 shrink-0" aria-hidden="true" /> {ANALYSIS_PAYWALL_TITLE}
      </div>
      <p className="mt-2 text-[15px] text-muted-foreground">{analysisPaywallText()}</p>
      <Button className="mt-4" onClick={onSubscribe} data-testid="analysis-paywall-subscribe">Оформить подписку</Button>
    </div>
  );
}

/** Окно-заглушка: пункт меню и кнопка под чатом без подписки. Сообщение в чат не отправляется. */
export function AnalysisPaywallDialog({ open, onOpenChange, onSubscribe }: { open: boolean; onOpenChange: (v: boolean) => void; onSubscribe: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(92vw,440px)]" data-testid="analysis-paywall">
        <DialogTitle className="flex items-center gap-2"><Lock className="size-5 shrink-0" aria-hidden="true" />{ANALYSIS_PAYWALL_TITLE}</DialogTitle>
        <DialogDescription className="text-[15px]">{analysisPaywallText()}</DialogDescription>
        <Button
          onClick={() => {
            onOpenChange(false);
            onSubscribe();
          }}
          data-testid="analysis-paywall-subscribe"
        >
          Оформить подписку
        </Button>
      </DialogContent>
    </Dialog>
  );
}
