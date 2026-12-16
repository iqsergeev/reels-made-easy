import { useId, useState } from "react";
import { ChevronDown, LockKeyhole, Plug, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/cabinet-i18n";
import type { OkiTextChatMode } from "@/lib/ai-models";

/** У OKI один текстовый маршрут сервера. Показываем его, но не обещаем выбор между провайдерами. */
export function ChatModelPicker({ mode, onOpenMcp }: {
  mode: OkiTextChatMode | "loading";
  onOpenMcp?: (() => void) | undefined;
}) {
  const { modelPicker: M } = useT().assistantChat;
  const [open, setOpen] = useState(false);
  const smartHintId = useId();
  const label =
    mode === "grok"
      ? "Grok"
      : mode === "openai-smart"
        ? M.smart
        : mode === "loading"
          ? M.loading
          : M.unavailable;
  const hint =
    mode === "grok" ? M.grokHint : mode === "openai-smart" ? M.smartHint : M.unavailableHint;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="chat-mode-trigger"
          aria-label={`${M.label}: ${label}`}
          disabled={mode === "loading"}
          className="chat-mode-btn inline-flex h-11 min-w-0 max-w-[46vw] shrink cursor-pointer items-center gap-1 rounded-full px-3 transition-colors disabled:cursor-default sm:max-w-[260px]"
        >
          <Sparkles className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate text-[14px] font-medium" data-testid="chat-model-label">
            {label}
          </span>
          {mode !== "loading" && (
            <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={8}
        collisionPadding={12}
        data-testid="chat-model-menu"
        className="chat-menu w-[min(320px,calc(100vw-24px))] rounded-2xl p-3"
      >
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{hint}</p>
        {mode === "grok" && (
          <div className="mt-3 space-y-3 border-t border-border pt-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium">
                <Plug className="size-4 shrink-0" aria-hidden="true" />
                {M.connectMcp}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{M.connectMcpUnavailable}</p>
              <a
                href="/cabinet?section=mcp"
                onClick={(event) => {
                  if (!onOpenMcp || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                  event.preventDefault();
                  setOpen(false);
                  onOpenMcp();
                }}
                className="mt-1 inline-flex min-h-11 items-center rounded-sm text-[13px] font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {M.connectXReels}
              </a>
            </div>
            <div>
              {/* The MCP dashboard shows inbound client activity, not authorization for OKI to use MCP. */}
              <button
                type="button"
                disabled
                aria-describedby={smartHintId}
                className="flex items-center gap-2 text-sm font-medium text-muted-foreground disabled:cursor-not-allowed"
              >
                <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />
                {M.mcpSmart}
              </button>
              <p id={smartHintId} className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {M.mcpSmartLocked}
              </p>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
