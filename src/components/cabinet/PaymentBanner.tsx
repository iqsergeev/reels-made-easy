import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SUPPORT_CONTACT } from "@/lib/cabinet-content";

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
  if (state === "none") return null;

  if (state === "checking") {
    return (
      <div className="mb-6 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <LoaderCircle className="size-4 shrink-0 animate-spin text-brand" />
        Оплата получена. Открываем доступ — это занимает несколько секунд.
      </div>
    );
  }

  if (state === "ok") {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-peach/60 bg-accent px-4 py-3 text-sm">
        <span>
          Оплата прошла, подписка активна. Можно собирать следующую партию — целиком и без водяного
          знака.
        </span>
        {onNext && (
          <Button size="sm" onClick={onNext}>
            Собрать следующую партию
          </Button>
        )}
      </div>
    );
  }

  if (state === "failed") {
    return (
      <div className="mb-6 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        Оплата не прошла — деньги не списаны. Можно попробовать ещё раз или выбрать другой способ.
      </div>
    );
  }

  // stuck: деньги ушли, а доступа нет. Почти всегда — оплата с другой почты.
  return (
    <div className="mb-6 rounded-lg border border-destructive/60 bg-card px-4 py-3 text-sm">
      Оплата прошла, но доступ пока не открылся. Чаще всего это значит, что платили с другой почты,
      а вошли под {email ?? "этой"}. Войдите под той почтой, которой платили
      {SUPPORT_CONTACT ? <> , или напишите нам: {SUPPORT_CONTACT}</> : null}.
    </div>
  );
}
