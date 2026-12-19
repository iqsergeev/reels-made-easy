import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Film, MessageCircle, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  deleteOkiConversation,
  listOkiConversations,
  openOkiConversation,
} from "@/lib/oki-conversations.functions";
import { forgetChatScroll } from "@/lib/chat-scroll";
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
  activeVideoChatId,
  onOpenVideoChat,
  onDeletedVideoChat,
  onPicked,
}: {
  /** Сейчас открыт раздел «Чат». */
  chatOpen: boolean;
  onOpenChat: () => void;
  /** ID открытого чата «Видео с нейросетями», если он сейчас на экране. */
  activeVideoChatId?: string | null;
  /** Открыть сохранённый чат «Видео с нейросетями». */
  onOpenVideoChat?: ((id: string) => void) | undefined;
  /** После удаления чата «Видео с нейросетями». */
  onDeletedVideoChat?: ((id: string) => void) | undefined;
  /** После выбора (на телефоне - закрыть шторку). */
  onPicked?: (() => void) | undefined;
}) {
  const A = useT().assistantChat;
  const [items, setItems] = useState<OkiConversationItem[]>([]);
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Диалог, для которого открыт вопрос «Удалить чат?». */
  const [confirmItem, setConfirmItem] = useState<OkiConversationItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const firstItemRef = useRef<HTMLLIElement>(null);
  const [scrollRequest, setScrollRequest] = useState(0);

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

  useEffect(() => {
    // Только явный клик по «Твои чаты», не открытие диалога и не обновление списка.
    if (scrollRequest)
      firstItemRef.current?.scrollIntoView?.({ block: "start", inline: "nearest", behavior: "smooth" });
  }, [scrollRequest]);

  if (!available || items.length === 0) return null;

  const setExpanded = (expanded: boolean) => {
    setOpen(expanded);
    try {
      window.localStorage.setItem(OPEN_KEY, expanded ? "1" : "0");
    } catch {
      // Без localStorage - только на эту вкладку.
    }
  };

  const showFirst = () => {
    setExpanded(true);
    setScrollRequest((n) => n + 1);
  };

  const pick = (item: OkiConversationItem) => {
    if (busyId) return;
    if (item.kind === "video") {
      onOpenVideoChat?.(item.id);
      onPicked?.();
      return;
    }
    const id = item.id;
    setBusyId(id);
    void Promise.resolve()
      .then(() => openOkiConversation({ data: { id } }))
      .then((res) => {
        if (res?.available) {
          loadSeq.current += 1;
          setItems(uniqueById(res.items ?? []));
          onOpenChat();
          notifyOkiConversationChanged({ id: res.activeId });
        }
      })
      .catch(() => {})
      .finally(() => {
        setBusyId(null);
        onPicked?.();
      });
  };

  /** «Удалить» в вопросе: удаляем на сервере только свой диалог; удалили открытый - чат перечитывает ленту. */
  const confirmDelete = () => {
    const target = confirmItem;
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    void Promise.resolve()
      .then(() => deleteOkiConversation({ data: { id: target.id } }))
      .then((res) => {
        if (!res?.deleted) {
          setDeleteError(A.chatDeleteError);
          return;
        }
        forgetChatScroll(target.id);
        loadSeq.current += 1;
        setItems(uniqueById(res.items ?? []));
        setConfirmItem(null);
        if (target.kind === "video") onDeletedVideoChat?.(target.id);
        if (target.active) notifyOkiConversationChanged({ id: res.activeId });
      })
      .catch(() => setDeleteError(A.chatDeleteError))
      .finally(() => setDeleting(false));
  };

  return (
    <div className="mt-2 flex min-w-0 flex-col" data-testid="oki-chat-list">
      <div className="flex min-w-0 items-center rounded-xl text-[var(--side-muted)] hover:bg-[var(--side-active)]">
        <button
          type="button"
          onClick={showFirst}
          aria-expanded={open}
          data-testid="oki-chat-list-heading"
          className="h-9 min-w-0 flex-1 cursor-pointer truncate rounded-l-xl pl-3 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {A.chatsList}
        </button>
        <button
          type="button"
          onClick={() => setExpanded(!open)}
          aria-expanded={open}
          aria-label={A.chatsList + (open ? " −" : " +")}
          data-testid="oki-chat-list-toggle"
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-r-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn("size-4 shrink-0 transition-transform", !open && "-rotate-90")}
            aria-hidden="true"
          />
        </button>
      </div>
      {open && (
        <ul className="flex min-w-0 flex-col gap-0.5" aria-label={A.chatsList}>
          {items.map((it, index) => {
            const isVideo = it.kind === "video";
            const current = isVideo ? Boolean(activeVideoChatId && activeVideoChatId === it.id) : chatOpen && it.active;
            return (
              <li key={it.id} ref={index === 0 ? firstItemRef : undefined} className="group relative min-w-0">
                <button
                  type="button"
                  onClick={() => pick(it)}
                  aria-current={current ? "true" : undefined}
                  data-testid="oki-chat-list-item"
                  data-kind={isVideo ? "video" : "oki"}
                  data-active={current || it.active ? "true" : "false"}
                  className={cn(
                    "flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl py-0 pl-3 pr-10 text-left text-[13px] text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    current && "bg-[var(--side-active)]",
                    busyId === it.id && "opacity-60",
                  )}
                >
                  {isVideo ? (
                    <Film className="size-4 shrink-0 text-[var(--side-muted)]" aria-hidden="true" data-testid="oki-chat-video-icon" />
                  ) : (
                    <MessageCircle className="size-4 shrink-0 text-[var(--side-muted)]" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{it.title || A.untitledChat}</span>
                </button>
                {/* Удалить чат: на телефоне видно всегда, на компьютере - при наведении или фокусе. */}
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmItem(it);
                  }}
                  aria-label={A.chatDelete + ": " + (it.title || A.untitledChat)}
                  title={A.chatDelete}
                  data-testid="oki-chat-delete"
                  className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[var(--side-muted)] transition-opacity hover:bg-[var(--side-active)] hover:text-[var(--side-text)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:opacity-0 lg:group-hover:opacity-100"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog
        open={confirmItem !== null}
        onOpenChange={(v) => {
          if (!v && !deleting) setConfirmItem(null);
        }}
      >
        <AlertDialogContent
          data-testid="oki-chat-delete-confirm"
          className="w-[min(92vw,400px)] max-w-none gap-4 rounded-2xl p-5"
        >
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-[17px]">{A.chatDeleteTitle}</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-snug">
              {A.chatDeleteText(confirmItem?.title || A.untitledChat)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-[13px] text-destructive" data-testid="oki-chat-delete-error">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter className="flex-row gap-2 space-x-0 sm:space-x-0">
            <AlertDialogCancel
              disabled={deleting}
              className="mt-0 h-10 flex-1 rounded-full text-[13px]"
              data-testid="oki-chat-delete-no"
            >
              {A.chatDeleteNo}
            </AlertDialogCancel>
            {/* Не AlertDialogAction: он закрывает окно сразу, а нам надо дождаться ответа сервера. */}
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              data-testid="oki-chat-delete-yes"
              className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full bg-destructive px-4 text-[13px] font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {A.chatDeleteYes}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
