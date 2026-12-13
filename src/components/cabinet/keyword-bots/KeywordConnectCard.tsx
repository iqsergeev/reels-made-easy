import { Facebook, Instagram } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Шаг «Подключи аккаунт»: показывается, пока нет ни одного аккаунта Instagram или Facebook.
 * Кнопки стоят в столбик, а в ряд - только если обе помещаются в карточку (flex-wrap + basis),
 * поэтому «Продолжить с Facebook» не вылезает за пунктирную рамку рядом с превью.
 */
export function KeywordConnectCard({
  onConnectInstagram,
  onConnectFacebook,
}: {
  onConnectInstagram?: (() => void) | undefined;
  onConnectFacebook?: (() => void) | undefined;
}) {
  const t = useT().keywordBots;
  const btn =
    "min-h-11 w-full min-w-0 max-w-full whitespace-normal px-3 text-center leading-tight sm:w-auto sm:flex-[1_1_13rem]";
  return (
    <div
      className="min-w-0 rounded-xl border border-dashed border-border p-4"
      data-testid="keyword-no-account"
    >
      <div className="break-words font-semibold">{t.noAccountTitle}</div>
      <p className="mt-1 break-words text-sm text-muted-foreground">{t.noAccountLead}</p>
      <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
        {onConnectInstagram && (
          <Button
            type="button"
            variant="outline"
            className={btn}
            onClick={onConnectInstagram}
            data-testid="keyword-connect-instagram"
          >
            <Instagram aria-hidden="true" />
            <span className="min-w-0 break-words">{t.continueInstagram}</span>
          </Button>
        )}
        {onConnectFacebook && (
          <Button
            type="button"
            variant="outline"
            className={btn}
            onClick={onConnectFacebook}
            data-testid="keyword-connect-facebook"
          >
            <Facebook aria-hidden="true" />
            <span className="min-w-0 break-words">{t.continueFacebook}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
