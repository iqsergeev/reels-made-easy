import { Instagram, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Автопубликация. «Подключить Instagram» ведёт на OAuth Zernio и оплаты не требует:
 * по подписке закрыта только публикация (publishOutputs проверяет подписку).
 */
export function AutopostOffer({
  onConnect,
  busy = false,
  error = false,
}: {
  onConnect: () => void;
  busy?: boolean;
  error?: boolean;
}) {
  const t = useT();
  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.autopost.title}</h1>

      <div className="mt-6 flex max-w-[760px] flex-wrap items-center justify-between gap-4 rounded-lg border border-peach/60 bg-accent p-6">
        <div>
          <div className="font-display text-[28px] font-bold">
            {t.autopost.price}{" "}
            <span className="font-sans text-[15px] font-medium text-muted-foreground">
              {t.autopost.perMonth}
            </span>
          </div>
          <div className="mt-1 text-[13px] text-muted-foreground">{t.autopost.requirement}</div>
        </div>
        <Button variant="hero" size="xl" disabled={busy} onClick={onConnect}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Instagram aria-hidden="true" />}
          {t.autopost.connect}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {t.autopost.error}
        </p>
      )}
    </>
  );
}
