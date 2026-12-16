import { lazy, Suspense, useState, type ReactNode } from "react";
import { ScanText } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { speechWords } from "@/lib/teleprompter";

const Reader = lazy(() => import("./SpeechReader"));

/** Встраивается в карточку сценария. Источник - только текст этой карточки, без чтения общего кэша. */
export function ScenarioReaderButton({
  script,
  disabled,
  className,
  children,
}: {
  script: string;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const { lang } = useLang();
  const title = useT().myContent.kinds.teleprompter.title;
  const [opened, setOpened] = useState<string | null>(null);
  const open = opened === script && !disabled;
  // Меняется карточка/профиль или началась перегенерация: прежний текст и камера не должны остаться.
  if (!open && opened !== null) setOpened(null);
  return (
    <Dialog open={open} onOpenChange={(value) => setOpened(value ? script : null)}>
      <DialogTrigger asChild>
        {children ? (
          <button type="button" className={className} disabled={disabled || !speechWords(script)} data-testid="open-teleprompter">
            {children}
          </button>
        ) : (
          <Button
            className={className}
            type="button"
            variant="outline"
            disabled={disabled || !speechWords(script)}
            data-testid="open-teleprompter"
          >
            <ScanText aria-hidden />
            {lang === "ru" ? "Открыть телесуфлёр" : "Open teleprompter"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-dvh max-w-[820px] gap-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:h-dvh max-sm:content-start sm:rounded-[22px] sm:p-6"
      >
        <DialogTitle className="pr-10">{title}</DialogTitle>
        {open && (
          <Suspense fallback={<div role="status">{lang === "ru" ? "Открываю…" : "Opening…"}</div>}>
            <Reader script={script} lang={lang} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
