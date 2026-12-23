import { X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import { AutopilotPanel, type AutopilotPanelState } from "./AutopilotPanel";

/** Панель автопилота из боковой колонки: здесь же режим Reels и музыка. */
export function AutopilotSheet({
  open,
  onClose,
  state,
  onToggle,
  onUploadMore,
  onOpenChat,
  onOpenPlan,
  onTogglePublish,
  onConnectAccount,
}: {
  onTogglePublish?: ((publish: boolean) => void) | undefined;
  onConnectAccount?: (() => void) | undefined;
  open: boolean;
  onClose: () => void;
  state: AutopilotPanelState & { onToggle: (enabled: boolean) => void; onUploadMore?: () => void };
  onToggle: (enabled: boolean) => void;
  onUploadMore?: (() => void) | undefined;
  onOpenChat?: (() => void) | undefined;
  onOpenPlan?: (() => void) | undefined;
}) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100]" data-testid="autopilot-sheet">
      <button type="button" aria-label={t.settings.close} tabIndex={-1} className="absolute inset-0 cursor-default bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.backings.autopilotPlanTitle}
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full flex-col bg-background shadow-2xl outline-none sm:w-[420px] sm:border-l sm:border-border"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-[17px] font-semibold">{t.backings.autopilotPlanTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settings.close}
            className={cn(
              "inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              sheetCloseFocusClass,
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <AutopilotPanel
            planOnly={!state.enabled || state.planOnly === true}
            state={state}
            onToggle={onToggle}
            onUploadMore={onUploadMore}
            onOpenChat={onOpenChat}
            onOpenPlan={onOpenPlan}
            onTogglePublish={onTogglePublish}
            onConnectAccount={onConnectAccount}
          />
        </div>
      </div>
    </div>
  );
}
