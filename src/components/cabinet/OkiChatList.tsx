import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { listOkiConversations, openOkiConversation } from "@/lib/oki-conversations.functions";
import type { OkiConversationItem } from "@/lib/oki-conversations.functions";
import { notifyOkiConversationChanged, OKI_CONVERSATION_EVENT } from "@/lib/chat-session";

const OPEN_KEY = "xreels-oki-chats-open";

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Один диалог - одна строка, даже если сервер вернул повтор. */
export function uniqueById(list: OkiConversationItem[]): OkiConversationItem[] {
  const seen = new Set<string>();
  return list.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

/**
 * Раскрывающийся список диалогов OKI в боковом меню.
 * Пока миграция диалогов не применена (available=false) или диалогов нет - списка нет.
 */
export function OkiChatList({
  chatOpen,
  onOpenChat,
  onPicked,
}: {
  /** Сейчас открыт раздел «Чат». */
  chatOpen: boolean;
  onOpenChat: () => void;
  /** После выбора (на телефоне - закрыть шторку). */
  onPicked?: (() => void) | undefined;
}) {
  const A = useT().assistantChat;
  const [items, setItems] = useState<OkiConversationItem[]>([]);
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  /** Номер последнего запроса списка: запоздавший ответ на более раннее обновление не затирает свежий список. */
  const loadSeq = useRef(0);
  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    void Promise.resolve()
      .then(() => listOkiConversations())
      .then((res) => {
        if (seq !== loadSeq.current) return;
        setAvailable(Boolean(res?.available));
        setItems(uniqueById(res?.items ?? []));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setOpen(readOpen());
    load();
    const onChange = () => load();
    window.addEventListener(OKI_CONVERSATION_EVENT, onChange);
    window.addEventListener("focus", onChange);
    return () => {
      window.removeEventListener(OKI_CONVERSATION_EVENT, onChange);
      window.removeEventListener("focus", onChange);
    };
  }, [load]);

  // Вернулись в «Чат» - обновим названия (первое сообщение даёт диалогу название).
  useEffect(() => {
    if (chatOpen) load();
  }, [chatOpen, load]);

  if (!available || items.length === 0) return null;

  const toggle = () => {
    setOpen((cur) => {
      try {
        window.localStorage.setItem(OPEN_KEY, cur ? "0" : "1");
      } catch {
        // Без localStorage - только на эту вкладку.
      }
      return !cur;
    });
  };

  const pick = (id: string) => {
    if (busyId) return;
    setBusyId(id);
    void Promise.resolve()
      .then(() => openOkiConversation({ data: { id } }))
      .then((res) => {
        if (res?.available) {
          loadSeq.current += 1;
          setItems(uniqueById(res.items ?? []));
          onOpenChat();
          notifyOkiConversationChanged();
        }
      })
      .catch(() => {})
      .finally(() => {
        setBusyId(null);
        onPicked?.();
      });
  };

  return (
    <div className="mt-2 flex min-w-0 flex-col" data-testid="oki-chat-list">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        data-testid="oki-chat-list-toggle"
        className="flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-[13px] text-[var(--side-muted)] transition-colors hover:bg-[var(--side-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate">{A.chatsList}</span>
        <ChevronDown
          className={cn("size-4 shrink-0 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ul className="flex min-w-0 flex-col gap-0.5" aria-label={A.chatsList}>
          {items.map((it) => {
            const current = chatOpen && it.active;
            return (
              <li key={it.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => pick(it.id)}
                  aria-current={current ? "true" : undefined}
                  data-testid="oki-chat-list-item"
                  data-active={it.active ? "true" : "false"}
                  className={cn(
                    "flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-[14px] text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    current && "bg-[var(--side-active)]",
                    busyId === it.id && "opacity-60",
                  )}
                >
                  <MessageCircle className="size-4 shrink-0 text-[var(--side-muted)]" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{it.title || A.untitledChat}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
