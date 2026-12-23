import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ScanText } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { combineOpeningAndScript, speechWords } from "@/lib/teleprompter";
import { cn } from "@/lib/utils";

const Recorder = lazy(() => import("./YappingRecorder").then((mod) => ({ default: mod.YappingRecorder })));

/** Встраивается в карточку сценария или ответ OKI. Источник - только переданный текст, без чтения общего кэша. */
export function ScenarioReaderButton({
  script,
  openings,
  disabled,
  className,
}: {
  script: string;
  openings?: readonly string[];
  disabled?: boolean;
  className?: string;
}) {
  const { lang } = useLang();
  const title = lang === "ru" ? "Телесуфлёр" : "Teleprompter";
  const [opened, setOpened] = useState<string | null>(null);
  const [selectedOpeningIndex, setSelectedOpeningIndex] = useState(0);

  const validOpenings = useMemo(
    () => (openings ?? []).map((item) => item.trim()).filter((item) => speechWords(item) > 0),
    [openings],
  );

  const open = opened === script && !disabled;
  // Меняется карточка/профиль или началась перегенерация: прежний текст и камера не должны остаться.
  if (!open && opened !== null) setOpened(null);

  useEffect(() => {
    setSelectedOpeningIndex(0);
  }, [script, validOpenings.length]);

  const activeOpening =
    validOpenings.length > 0
      ? validOpenings[Math.min(selectedOpeningIndex, validOpenings.length - 1)]
      : null;
  const activeScript = useMemo(
    () => combineOpeningAndScript(script, activeOpening),
    [script, activeOpening],
  );

  const openingsPicker =
    validOpenings.length > 0 ? (
          <div
            className="grid gap-2 rounded-2xl border border-border bg-card/60 p-3"
            data-testid="teleprompter-openings"
          >
            <p className="text-xs font-medium text-muted-foreground">
              {lang === "ru"
                ? "Первая фраза - выбери вариант для старта:"
                : "Opening line - pick one to start:"}
            </p>
            <div className="grid gap-1.5" role="group" aria-label={lang === "ru" ? "Варианты первой фразы" : "Opening line options"}>
              {validOpenings.map((phrase, index) => {
                const active = index === Math.min(selectedOpeningIndex, validOpenings.length - 1);
                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={active}
                    data-testid={`teleprompter-opening-${index}`}
                    onClick={() => setSelectedOpeningIndex(index)}
                    className={cn(
                      "w-full cursor-pointer rounded-xl border px-3 py-2 text-left text-xs leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-foreground/50 bg-[var(--pill)] font-medium text-foreground"
                        : "border-border bg-transparent text-muted-foreground hover:border-foreground/25 hover:text-foreground",
                    )}
                  >
                    <span className="mr-1.5 text-muted-foreground">{index + 1}.</span>
                    <span>{phrase}</span>
                  </button>
                );
              })}
            </div>
          </div>
    ) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpened(value ? script : null);
        if (!value) setSelectedOpeningIndex(0);
      }}
    >
      <DialogTrigger asChild>
        <Button
          className={className}
          type="button"
          variant="outline"
          disabled={disabled || !speechWords(activeScript)}
          data-testid="open-teleprompter"
        >
          <ScanText aria-hidden />
          {lang === "ru" ? "Открыть телесуфлёр" : "Open teleprompter"}
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-dvh max-w-[820px] gap-2 overflow-y-auto overscroll-contain p-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:h-dvh max-sm:content-start sm:rounded-[22px] sm:p-6"
      >
        <DialogTitle className="pr-10">{title}</DialogTitle>
        {open && (
          <Suspense fallback={<div role="status">{lang === "ru" ? "Открываю…" : "Opening…"}</div>}>
            <Recorder script={activeScript} lang={lang} beforeSettings={openingsPicker} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
