import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Plug, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/cabinet-i18n";
import { CHAT_MODEL_IDS, normalizeChatModel, type ChatModelId } from "@/lib/consilium-pricing";

export type ChatAnswerMode = ChatModelId;
const STORAGE_KEY = "xreels.chat.answerMode";


const VIEW_PAD = 16;
const SIDE_OFFSET = 8;

type MenuPlacement = { side: "top" | "bottom"; align: "start" | "end"; maxHeight: number };

/**
 * Сторона и предельная высота меню «Нейросеть»: считаем место над кнопкой и под ней
 * до края видимого окна (с отступом 16px) и открываем туда, где места больше.
 * Если список всё равно не помещается целиком, высота ограничивается доступным местом,
 * а сам список прокручивается внутри.
 */
export function computeChatMenuPlacement(
  rect: { top: number; bottom: number; left: number; right: number },
  view: { top: number; bottom: number; left: number; right: number },
  menuWidth: number,
): MenuPlacement {
  const below = view.bottom - rect.bottom - SIDE_OFFSET - VIEW_PAD;
  const above = rect.top - view.top - SIDE_OFFSET - VIEW_PAD;
  const side: "top" | "bottom" = above >= below ? "top" : "bottom";
  const maxHeight = Math.max(0, Math.floor(Math.max(above, below)));
  // По горизонтали: если список, выровненный по левому краю кнопки, уходит за правый край - выравниваем по правому.
  const align: "start" | "end" =
    rect.left + menuWidth > view.right - 12 && rect.right - menuWidth >= view.left + 12 ? "end" : "start";
  return { side, align, maxHeight };
}

function readViewport() {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  if (vv && vv.height > 0) {
    return {
      top: vv.offsetTop,
      bottom: vv.offsetTop + vv.height,
      left: vv.offsetLeft,
      right: vv.offsetLeft + vv.width,
    };
  }
  return { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
}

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
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement>({ side: "top", align: "start", maxHeight: 480 });
  const updatePlacement = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const view = readViewport();
    const menuWidth = Math.min(360, view.right - view.left - 24);
    const next = computeChatMenuPlacement(el.getBoundingClientRect(), view, menuWidth);
    setPlacement((prev) =>
      prev.side === next.side && prev.align === next.align && prev.maxHeight === next.maxHeight ? prev : next,
    );
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    updatePlacement();
    // Пересчитываем при изменении размера окна и при любой прокрутке (в том числе ленты чата).
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    window.addEventListener("orientationchange", updatePlacement);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", updatePlacement);
    vv?.addEventListener("scroll", updatePlacement);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
      window.removeEventListener("orientationchange", updatePlacement);
      vv?.removeEventListener("resize", updatePlacement);
      vv?.removeEventListener("scroll", updatePlacement);
    };
  }, [open, updatePlacement]);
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
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Считаем сторону и высоту до отрисовки меню, чтобы оно сразу открылось в нужную сторону.
        if (next) updatePlacement();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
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
        align={placement.align}
        side={placement.side}
        sideOffset={SIDE_OFFSET}
        avoidCollisions={false}
        collisionPadding={12}
        data-testid="chat-model-menu"
        data-side-choice={placement.side}
        style={{
          maxHeight: placement.maxHeight,
          overflowY: "auto",
          overscrollBehavior: "contain",
          WebkitOverflowScrolling: "touch",
        }}
        className="chat-menu max-h-[calc(100dvh-32px)] w-[min(360px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl p-3"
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
