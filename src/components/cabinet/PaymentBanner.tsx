import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SUPPORT_CONTACT } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";

export type PaymentState = "none" | "checking" | "ok" | "stuck" | "failed";

/** Что человек видит, вернувшись со страницы оплаты.
 *  Доступ открывает вебхук, поэтому между возвратом и подпиской есть пауза. */
export function PaymentBanner({
  state,
  email,
  onNext,
}: {
  state: PaymentState;
  email: string | null;
  /** Кнопка «Собрать следующую партию» после успешной оплаты. */
  onNext?: () => void;
}) {
  const t = useT();
  if (state === "none") return null;

  if (state === "checking") {
    return (
      <div className="mb-6 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <LoaderCircle className="size-4 shrink-0 animate-spin text-brand" />
        {t.payment.checking}
      </div>
    );
  }

  if (state === "ok") {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-peach/60 bg-accent px-4 py-3 text-sm">
        <span>{t.payment.ok}</span>
        {onNext && (
          <Button size="sm" onClick={onNext}>
            {t.payment.next}
          </Button>
        )}
      </div>
    );
  }

  if (state === "failed") {
    return (
      <div className="mb-6 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        {t.payment.failed}
      </div>
    );
  }

  // stuck: деньги ушли, а доступа нет. Почти всегда — оплата с другой почты.
  return (
    <div className="mb-6 rounded-lg border border-destructive/60 bg-card px-4 py-3 text-sm">
      {t.payment.stuck(email)}
      {SUPPORT_CONTACT ? t.payment.support(SUPPORT_CONTACT) : null}.
    </div>
  );
}
