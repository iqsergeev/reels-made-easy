import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";

export type DrawerStatusTone = "ready" | "published" | "draft" | "failed";

function useIsDrawerDesktop(): boolean {
  const [desktop, setDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 768px)").matches,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return desktop;
}

const STATUS_PILL_STYLES: Record<DrawerStatusTone, { pill: string; dot: string }> = {
  ready: {
    pill: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  published: {
    pill: "bg-[#2f80ff]/15 text-[#2f80ff] dark:text-[#7fb0ff]",
    dot: "bg-[#2f80ff]",
  },
  draft: {
    pill: "bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  failed: {
    pill: "bg-red-500/15 text-red-700 dark:bg-red-950/70 dark:text-red-300",
    dot: "bg-red-500",
  },
};

export function ContentItemDrawer({
  open,
  onOpenChange,
  kindLabel,
  preview,
  title,
  statusText,
  statusTone,
  meta,
  children,
  footer,
  testId = "content-item-drawer",
  bodyTestId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kindLabel: string;
  preview: ReactNode;
  title: string;
  statusText: string;
  statusTone: DrawerStatusTone;
  meta?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  testId?: string;
  bodyTestId?: string;
}) {
  const t = useT();
  const desktop = useIsDrawerDesktop();
  const pillStyle = STATUS_PILL_STYLES[statusTone];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        aria-describedby={undefined}
        data-testid={testId}
        className={cn(
          "flex flex-col gap-0 overflow-hidden p-0 [&>button:first-of-type]:hidden",
          desktop
            ? "h-full w-full max-w-[420px] sm:max-w-[420px] border-l border-border bg-background"
            : "max-h-[88dvh] w-full rounded-t-[20px] border-t border-border bg-background",
        )}
      >
        {!desktop && (
          <div className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full bg-muted-foreground/35" aria-hidden="true" />
        )}

        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-3 px-5",
            desktop ? "border-b border-border py-4" : "pb-2.5 pt-2",
          )}
        >
          <SheetTitle className="truncate text-[15px] font-semibold text-foreground">{kindLabel}</SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t.library.close}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-muted text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4" data-testid={bodyTestId}>
          <div className={cn(desktop ? "block" : "flex items-start gap-3.5")}>
            <div
              className={cn(
                "relative aspect-[9/16] shrink-0 overflow-hidden border border-border bg-muted",
                desktop ? "mx-auto w-[200px] rounded-[14px]" : "w-[96px] rounded-[10px]",
              )}
            >
              {preview}
            </div>

            <div className={cn("min-w-0 flex-1", desktop ? "mt-4" : "mt-0.5")}>
              <h3 className={cn("font-bold leading-snug text-foreground", desktop ? "text-[18px]" : "text-[16px]")}>
                {title}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold",
                    pillStyle.pill,
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", pillStyle.dot)} aria-hidden="true" />
                  {statusText}
                </span>
                {meta}
              </div>
            </div>
          </div>

          {children ? <div className="mt-4 min-w-0 space-y-4">{children}</div> : null}
        </div>

        {footer ? (
          <div className="shrink-0 border-t border-border bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5">
            {footer}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
