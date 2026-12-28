import { useEffect, useState } from "react";
import { Check, ChevronDown, Plug, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/cabinet-i18n";
import { CHAT_MODEL_IDS, normalizeChatModel, type ChatModelId } from "@/lib/consilium-pricing";

export type ChatAnswerMode = ChatModelId;
const STORAGE_KEY = "xreels.chat.answerMode";

/** Выбор нейросети в «Чате»: «Консилиум» по умолчанию, 4 флагмана по отдельности или своя нейросеть. */
export function readChatAnswerMode(): ChatAnswerMode {
  try {
    return typeof localStorage !== "undefined" ? normalizeChatModel(localStorage.getItem(STORAGE_KEY)) : "consilium";
  } catch {
    return "consilium";
  }
}

export function ChatModelPicker({ onOpenMcp, compact }: {
  onOpenMcp?: (() => void) | undefined;
  compact?: boolean;
}) {
  const { modelPicker: M } = useT().assistantChat;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ChatAnswerMode>("consilium");
  useEffect(() => {
    setMode(readChatAnswerMode());
  }, []);
  const choose = (next: ChatAnswerMode) => {
    setMode(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* без хранилища выбор живёт до перезагрузки */
    }
  };
  const names: Record<ChatModelId, string> = {
    consilium: M.consilium,
    "grok-4.7": "Grok 4.7",
    "gpt-6.3-astra": "GPT-6.3 Astra",
    "claude-opus-5-6": "Claude Opus 5.6",
    "gemini-3.1-pro": "Gemini 3.1 Pro",
    own: M.own,
  };
  const hints: Record<ChatModelId, string> = {
    consilium: M.priceConsilium,
    "grok-4.7": M.priceSingle,
    "gpt-6.3-astra": M.priceSingle,
    "claude-opus-5-6": M.priceSingle,
    "gemini-3.1-pro": M.priceSingle,
    own: M.priceOwn,
  };
  const label = names[mode];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="chat-mode-trigger"
          data-mode={mode}
          aria-label={M.label + ": " + label}
          title={label}
          className="chat-mode-btn inline-flex h-9 min-w-0 max-w-[40vw] shrink cursor-pointer items-center gap-1 rounded-full px-2 transition-colors sm:max-w-[200px]"
        >
          <Users className="size-[18px] shrink-0" aria-hidden="true" />
          {!compact && (
            <span className="hidden min-w-0 truncate text-[13px] font-medium sm:inline" data-testid="chat-model-label">
              {label}
            </span>
          )}
          <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={8}
        collisionPadding={12}
        data-testid="chat-model-menu"
        className="chat-menu w-[min(360px,calc(100vw-24px))] rounded-2xl p-3"
      >
        <p className="text-sm font-semibold">{M.label}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{M.consiliumHint}</p>
        <div className="mt-3 space-y-1 border-t border-border pt-2" role="radiogroup" aria-label={M.label}>
          {CHAT_MODEL_IDS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-testid={"chat-mode-" + m}
              onClick={() => choose(m)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-1 text-left hover:bg-muted"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{names[m]}</span>
                <span className="block text-[12px] leading-snug text-muted-foreground">{hints[m]}</span>
              </span>
              {mode === m && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <p className="mt-1 px-2 text-[12px] leading-relaxed text-muted-foreground">{M.ownHint}</p>
        <a
          href="/cabinet?section=mcp"
          onClick={(event) => {
            if (!onOpenMcp || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
            event.preventDefault();
            setOpen(false);
            onOpenMcp();
          }}
          className="mt-1 inline-flex min-h-11 items-center gap-2 px-2 text-[13px] font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plug className="size-4 shrink-0" aria-hidden="true" />
          {M.connectOwn}
        </a>
      </PopoverContent>
    </Popover>
  );
}
