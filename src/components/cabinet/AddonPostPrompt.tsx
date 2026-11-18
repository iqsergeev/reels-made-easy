import { useState, type MouseEvent } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { addonPrice } from "@/lib/account-addons";
import type { PublishNetwork } from "@/lib/publish-targets";
import { usePublishAccess } from "./publish-access-context";

/**
 * Ролик без доплаты за аккаунт: «Опубликовать» нет, только выложить самому.
 * Подсказка «Пора выложить», «Скопировать подпись» и ссылка на оплату автопубликации.
 */
export function AddonPostPrompt({
  caption,
  due,
  network,
  className = "",
}: {
  caption: string;
  /** Слот уже наступил - «Пора выложить». */
  due: boolean;
  /** Аккаунт без доплаты, к которому ведёт ссылка на оплату. */
  network: PublishNetwork;
  className?: string;
}) {
  const t = useT();
  const { lang } = useLang();
  const access = usePublishAccess();
  const [notice, setNotice] = useState<"copied" | "error" | null>(null);

  async function copy(e: MouseEvent) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(caption);
      setNotice("copied");
    } catch {
      setNotice("error");
    }
  }

  return (
    <div
      className={`rounded-md border border-border bg-muted/40 p-2 ${className}`}
      data-testid="addon-post-prompt"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="text-[12px] font-semibold leading-snug">
        {due ? t.addons.timeToPost : t.addons.postYourself}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {caption.trim() ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-[12px]"
            onClick={(e) => void copy(e)}
          >
            <Copy aria-hidden="true" /> {t.addons.copyCaption}
          </Button>
        ) : null}
        {access.onOpenAddons ? (
          <button
            type="button"
            className="text-[12px] font-semibold text-brand underline underline-offset-2"
            onClick={(e) => {
              e.stopPropagation();
              access.onOpenAddons?.(network);
            }}
          >
            {t.addons.payCta(addonPrice(lang))}
          </button>
        ) : null}
      </div>
      {notice ? (
        <p
          role="status"
          className={`mt-1 text-[11px] ${notice === "copied" ? "text-brand" : "text-destructive"}`}
        >
          {notice === "copied" ? t.addons.copied : t.addons.copyError}
        </p>
      ) : null}
    </div>
  );
}
