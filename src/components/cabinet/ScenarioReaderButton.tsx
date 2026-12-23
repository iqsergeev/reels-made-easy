import { lazy, Suspense, useMemo, useState } from "react";
import { ScanText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLang } from "@/lib/i18n";
import { combineOpeningAndScript, speechWords } from "@/lib/teleprompter";
import { cn } from "@/lib/utils";
import type { YappingAspectRatio } from "@/lib/yapping-drafts";

const Recorder = lazy(() =>
  import("./YappingRecorder").then((m) => ({ default: m.YappingRecorder })),
);

export function TeleprompterRecorderDialog({
  open,
  onOpenChange,
  script,
  aspectRatio = "9:16",
  draftId = null,
  onDraftRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  script: string;
  aspectRatio?: YappingAspectRatio;
  draftId?: string | null;
  onDraftRecorded?: ((draftId: string) => void) | undefined;
}) {
  const { lang } = useLang();
  const title = lang === "ru" ? "Телесуфлёр" : "Teleprompter";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        data-teleprompter-dialog=""
        className="max-h-dvh max-w-[820px] gap-2 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.375rem,env(safe-area-inset-top))] top-0 h-dvh translate-y-0 content-start rounded-none sm:rounded-none sm:px-6 sm:pb-6"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {open && (
          <Suspense fallback={<div role="status">{lang === "ru" ? "Открываю…" : "Opening…"}</div>}>
            <Recorder
              script={script}
              lang={lang}
              initialAspectRatio={aspectRatio}
              draftId={draftId}
              onDraftRecorded={onDraftRecorded}
            />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Открывает «Телесуфлёр» в окне для любого готового текста сценария (и для сценариев Яппинга из чата OKI). */
export function ScenarioReaderButton({
  script,
  openings,
  disabled,
  className,
  aspectRatio = "9:16",
  draftId = null,
  onDraftRecorded,
}: {
  script: string;
  /** 3 варианта первой фразы из ответа OKI для сценария «Яппинг» — выбранная фраза подставляется в начало суфлёра. */
  openings?: string[];
  disabled?: boolean;
  className?: string;
  aspectRatio?: YappingAspectRatio;
  draftId?: string | null;
  onDraftRecorded?: ((draftId: string) => void) | undefined;
}) {
  const { lang } = useLang();
  const [opened, setOpened] = useState<string | null>(null);
  const [selectedOpeningIndex, setSelectedOpeningIndex] = useState(0);
  const cleanOpenings = useMemo(
    () => (openings ?? []).map((o) => o.trim()).filter(Boolean),
    [openings],
  );
  const activeScript = useMemo(
    () => combineOpeningAndScript(cleanOpenings[selectedOpeningIndex] ?? "", script),
    [cleanOpenings, selectedOpeningIndex, script],
  );
  const open = opened !== null && opened === script;
  const title = lang === "ru" ? "Телесуфлёр" : "Teleprompter";

  const openingsPicker =
    cleanOpenings.length > 0 ? (
      <div className="grid gap-1.5" data-testid="teleprompter-opening-picker">
        <p className="text-xs font-medium text-muted-foreground">
          {lang === "ru" ? "Первая фраза (хук)" : "Opening line"}
        </p>
        <div className="grid gap-1.5">
          {cleanOpenings.map((phrase, index) => {
            const active = index === selectedOpeningIndex;
            return (
              <button
                key={index}
                type="button"
                aria-pressed={active}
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
        data-teleprompter-dialog=""
        className="max-h-dvh max-w-[820px] gap-2 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.375rem,env(safe-area-inset-top))] top-0 h-dvh translate-y-0 content-start rounded-none sm:rounded-none sm:px-6 sm:pb-6"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {open && (
          <Suspense fallback={<div role="status">{lang === "ru" ? "Открываю…" : "Opening…"}</div>}>
            <Recorder
              script={activeScript}
              lang={lang}
              initialAspectRatio={aspectRatio}
              draftId={draftId}
              onDraftRecorded={onDraftRecorded}
              beforeSettings={openingsPicker}
            />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
