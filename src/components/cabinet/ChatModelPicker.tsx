import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, ChevronDown, Lock, Plug, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/cabinet-i18n";
import { CHAT_MODEL_IDS, normalizeChatModel, type ChatModelId } from "@/lib/consilium-pricing";

export type ChatAnswerMode = ChatModelId;
const STORAGE_KEY = "xreels.chat.answerMode";


const VIEW_PAD = 16;
const SIDE_OFFSET = 8;

type MenuPlacement = { side: "top" | "bottom"; align: "start" | "end"; alignOffset: number; maxHeight: number };

/** Отступ меню от левого и правого края экрана. */
export const MENU_EDGE_PAD = 12;
/** Желаемая ширина меню (22rem). */
export const MENU_WIDTH = 352;

/** Ширина меню: не шире 22rem и не шире экрана минус отступы по 12px с обеих сторон. */
export function computeChatMenuWidth(view: { left: number; right: number }): number {
  return Math.max(0, Math.floor(Math.min(MENU_WIDTH, view.right - view.left - MENU_EDGE_PAD * 2)));
}

/**
 * Горизонтальный сдвиг меню относительно выравнивания по левому краю кнопки (align="start").
 * Radix с avoidCollisions={false} не сдвигает меню от краёв экрана, поэтому сдвиг считаем сами:
 * если меню, начатое от левого края кнопки, выходит за правый край (минус 12px), сдвигаем его влево
 * ровно настолько, чтобы правый край встал на view.right - 12, но не левее view.left + 12.
 * Для align="start" отрицательный alignOffset в Radix/floating-ui сдвигает меню влево.
 */
export function computeChatMenuAlignOffset(
  rect: { left: number },
  view: { left: number; right: number },
  menuWidth: number,
): number {
  const minLeft = view.left + MENU_EDGE_PAD;
  const maxLeft = view.right - MENU_EDGE_PAD - menuWidth;
  let left = rect.left;
  if (left > maxLeft) left = maxLeft;
  if (left < minLeft) left = minLeft;
  return Math.round(left - rect.left);
}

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
  // По горизонтали всегда выравниваем по левому краю кнопки и сдвигаем вычисленным alignOffset,
  // чтобы меню осталось в пределах [view.left + 12, view.right - 12] даже при avoidCollisions={false}.
  const align: "start" | "end" = "start";
  const alignOffset = computeChatMenuAlignOffset(rect, view, Math.min(menuWidth, computeChatMenuWidth(view)));
  return { side, align, alignOffset, maxHeight };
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

const MODE_EVENT = "xreels:chat-answer-mode";

/**
 * Выбор нейросети в «Чате»: «Консилиум» по умолчанию при активной платной подписке (от 1 690 ₽) и у владельца,
 * иначе доступная «Своя нейросеть». 4 флагмана по отдельности или своя нейросеть - по выбору.
 * consiliumAllowed = false: сохранённый «Консилиум» тоже превращается в доступный режим.
 */
export function readChatAnswerMode(consiliumAllowed = true): ChatAnswerMode {
  const fallback: ChatAnswerMode = consiliumAllowed ? "consilium" : "own";
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const mode = normalizeChatModel(raw);
    return mode === "consilium" && !consiliumAllowed ? "own" : mode;
  } catch {
    return fallback;
  }
}

function subscribeMode(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(MODE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(MODE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Текущий режим ответа с учётом подписки - для статуса ожидания в ленте чата. */
export function useChatAnswerMode(consiliumAllowed: boolean): ChatAnswerMode {
  return useSyncExternalStore(
    subscribeMode,
    () => readChatAnswerMode(consiliumAllowed),
    () => (consiliumAllowed ? "consilium" : "own"),
  );
}

export function ChatModelPicker({ onOpenMcp, onOpenSubscription, consiliumAllowed = true, compact }: {
  onOpenMcp?: (() => void) | undefined;
  /** Клик по «Консилиуму» без платной подписки: открыть оформление подписки. */
  onOpenSubscription?: (() => void) | undefined;
  /** Активная платная подписка от 1 690 ₽ или владелец. */
  consiliumAllowed?: boolean;
  compact?: boolean;
}) {
  const { modelPicker: M } = useT().assistantChat;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement>({ side: "top", align: "start", alignOffset: 0, maxHeight: 480 });
  const [menuWidth, setMenuWidth] = useState<number>(MENU_WIDTH);
  const updatePlacement = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const view = readViewport();
    const menuWidth = computeChatMenuWidth(view);
    const next = computeChatMenuPlacement(el.getBoundingClientRect(), view, menuWidth);
    setMenuWidth((prev) => (prev === menuWidth ? prev : menuWidth));
    setPlacement((prev) =>
      prev.side === next.side &&
      prev.align === next.align &&
      prev.alignOffset === next.alignOffset &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next,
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
  const [mode, setModeState] = useState<ChatAnswerMode>(consiliumAllowed ? "consilium" : "own");
  useEffect(() => {
    setModeState(readChatAnswerMode(consiliumAllowed));
  }, [consiliumAllowed]);
  const setMode = (next: ChatAnswerMode) => {
    setModeState(next);
    if (typeof window !== "undefined") window.dispatchEvent(new Event(MODE_EVENT));
  };
  const choose = (next: ChatAnswerMode) => {
    if (next === "consilium" && !consiliumAllowed) {
      setOpen(false);
      onOpenSubscription?.();
      return;
    }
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
        alignOffset={placement.alignOffset}
        side={placement.side}
        sideOffset={SIDE_OFFSET}
        avoidCollisions={false}
        collisionPadding={12}
        data-testid="chat-model-menu"
        data-side-choice={placement.side}
        style={{
          maxHeight: placement.maxHeight,
          // Та же ширина, что участвует в расчёте горизонтального сдвига (учитывает visualViewport).
          width: menuWidth,
          overflowY: "auto",
          overscrollBehavior: "contain",
          WebkitOverflowScrolling: "touch",
        }}
        className="chat-menu max-h-[calc(100dvh-32px)] w-[min(22rem,calc(100vw-24px))] max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-2xl p-3 pb-4"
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
              data-locked={m === "consilium" && !consiliumAllowed ? "true" : undefined}
              onClick={() => choose(m)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-1 text-left hover:bg-muted"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{names[m]}</span>
                <span className="block text-[12px] leading-snug text-muted-foreground">{hints[m]}</span>
                {m === "consilium" && !consiliumAllowed && (
                  <span
                    data-testid="chat-mode-consilium-locked"
                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground"
                  >
                    <Lock className="size-3 shrink-0" aria-hidden="true" />
                    {M.consiliumLocked}
                  </span>
                )}
              </span>
              {mode === m && !(m === "consilium" && !consiliumAllowed) && <Check className="size-4 shrink-0" aria-hidden="true" />}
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
