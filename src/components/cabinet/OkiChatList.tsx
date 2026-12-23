import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Film, LoaderCircle, MessageCircle, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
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
  renameOkiConversation,
} from "@/lib/oki-conversations.functions";
import { forgetChatScroll } from "@/lib/chat-scroll";
import type { OkiConversationItem } from "@/lib/oki-conversations.functions";
import { notifyOkiConversationChanged, OKI_CONVERSATION_EVENT, OKI_CONVERSATIONS_LIST_EVENT } from "@/lib/chat-session";
import {
  clearChatUnreadReady,
  hasChatUnreadReady,
  isChatBusy,
  useOkiChatActivity,
} from "@/lib/oki-chat-activity";

const OPEN_KEY = "xreels-oki-chats-open";
const CHAT_TITLE_MAX = 80;
const MENU_WIDTH = 176;
const MENU_HEIGHT = 88;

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

/** «Мои чаты»: без дублей и без пустых, ещё не начатых чатов. */
export function visibleChats(list: OkiConversationItem[]): OkiConversationItem[] {
  return uniqueById(list).filter((x) => !x.empty);
}

type ActionsMenuState = {
  item: OkiConversationItem;
  top: number;
  left: number;
};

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
  const activity = useOkiChatActivity();
  const [items, setItems] = useState<OkiConversationItem[]>([]);
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Открытое меню действий (Переименовать / Удалить) у конкретного чата. */
  const [menuState, setMenuState] = useState<ActionsMenuState | null>(null);
  /** Встроенное редактирование названия выбранного чата. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  /** Диалог, для которого открыт вопрос «Удалить чат?». */
  const [confirmItem, setConfirmItem] = useState<OkiConversationItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const firstItemRef = useRef<HTMLLIElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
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
        setItems(visibleChats(res?.items ?? []));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setOpen(readOpen());
    load();
    const onChange = () => load();
    window.addEventListener(OKI_CONVERSATION_EVENT, onChange);
    window.addEventListener(OKI_CONVERSATIONS_LIST_EVENT, onChange);
    window.addEventListener("focus", onChange);
    return () => {
      window.removeEventListener(OKI_CONVERSATION_EVENT, onChange);
      window.removeEventListener(OKI_CONVERSATIONS_LIST_EVENT, onChange);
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

  // Закрытие меню действий при клике снаружи, Escape или изменении окна.
  useEffect(() => {
    if (!menuState) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (menuRef.current?.contains(target)) return;
      if (target?.closest?.('[data-testid="oki-chat-actions"]')) return;
      setMenuState(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuState(null);
    };
    const onClose = () => setMenuState(null);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onClose);
    };
  }, [menuState]);

  // Фокус и выделение текста при входе в режим переименования.
  useEffect(() => {
    if (!editingId) return;
    const input = renameInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [editingId]);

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

  const openActionsMenu = (item: OkiConversationItem, button: HTMLButtonElement) => {
    if (menuState?.item.id === item.id) {
      setMenuState(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setMenuState({ item, top: 0, left: 0 });
      return;
    }
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, vw - MENU_WIDTH - 8));
    const fitsBelow = rect.bottom + 4 + MENU_HEIGHT <= vh - 8;
    const top = fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - MENU_HEIGHT - 4);
    setMenuState({ item, top, left });
  };

  const startRename = (item: OkiConversationItem) => {
    setMenuState(null);
    setEditingId(item.id);
    setEditValue(item.title || "");
    setRenameError(null);
  };

  const cancelRename = () => {
    if (renaming) return;
    setEditingId(null);
    setEditValue("");
    setRenameError(null);
  };

  const submitRename = (item: OkiConversationItem) => {
    if (renaming) return;
    const normalized = editValue.replace(/\s+/g, " ").trim().slice(0, CHAT_TITLE_MAX).trimEnd();
    if (!normalized) {
      setRenameError(A.chatRenameEmpty);
      renameInputRef.current?.focus();
      return;
    }
    if (normalized === (item.title || "").trim()) {
      setEditingId(null);
      setEditValue("");
      setRenameError(null);
      return;
    }
    setRenaming(true);
    setRenameError(null);
    void Promise.resolve()
      .then(() => renameOkiConversation({ data: { id: item.id, title: normalized } }))
      .then((res) => {
        if (!res?.renamed) {
          setRenameError(A.chatRenameError);
          return;
        }
        loadSeq.current += 1;
        setItems(visibleChats(res.items ?? []));
        setEditingId(null);
        setEditValue("");
        setRenameError(null);
      })
      .catch(() => setRenameError(A.chatRenameError))
      .finally(() => setRenaming(false));
  };

  const pick = (item: OkiConversationItem) => {
    if (busyId || editingId === item.id) return;
    setMenuState(null);
    clearChatUnreadReady(item.id);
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
          setItems(visibleChats(res.items ?? []));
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
        setItems(visibleChats(res.items ?? []));
        setConfirmItem(null);
        if (target.kind === "video") onDeletedVideoChat?.(target.id);
        if (target.active) notifyOkiConversationChanged({ id: res.activeId });
      })
      .catch(() => setDeleteError(A.chatDeleteError))
      .finally(() => setDeleting(false));
  };

  const actionsMenu =
    menuState && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-testid="oki-chat-actions-menu"
            style={{ top: menuState.top, left: menuState.left, width: MENU_WIDTH }}
            className="fixed z-[120] flex flex-col gap-0.5 rounded-xl border border-[var(--side-border)] bg-[var(--side-bg)] p-1 text-[var(--side-text)] shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              data-testid="oki-chat-rename"
              onClick={() => startRename(menuState.item)}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:bg-[var(--side-active)] focus-visible:outline-none"
            >
              <Pencil className="size-3.5 shrink-0 text-[var(--side-muted)]" aria-hidden="true" />
              <span className="truncate">{A.chatRename}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="oki-chat-delete"
              onClick={() => {
                const target = menuState.item;
                setMenuState(null);
                setDeleteError(null);
                setConfirmItem(target);
              }}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:bg-[var(--side-active)] focus-visible:outline-none"
            >
              <Trash2 className="size-3.5 shrink-0 text-[var(--side-muted)]" aria-hidden="true" />
              <span className="truncate">{A.chatDeleteYes}</span>
            </button>
          </div>,
          document.body,
        )
      : null;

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
          aria-label={A.chatsList + (open ? " -" : " +")}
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
            const isEditing = editingId === it.id;
            const isMenuOpen = menuState?.item.id === it.id;
            const isActivityBusy = !isVideo && isChatBusy(activity, it.id);
            const isUnreadReady = !isVideo && !current && hasChatUnreadReady(activity, it.id);

            if (isEditing) {
              return (
                <li key={it.id} ref={index === 0 ? firstItemRef : undefined} className="min-w-0 py-0.5">
                  <form
                    data-testid="oki-chat-rename-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitRename(it);
                    }}
                    className="flex min-w-0 items-center gap-1 rounded-xl bg-[var(--side-active)] px-1.5 py-1"
                  >
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={editValue}
                      maxLength={CHAT_TITLE_MAX}
                      disabled={renaming}
                      placeholder={A.chatRenamePlaceholder}
                      aria-label={A.chatRenamePlaceholder}
                      data-testid="oki-chat-rename-input"
                      onChange={(e) => {
                        setEditValue(e.target.value);
                        if (renameError) setRenameError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          cancelRename();
                        }
                      }}
                      className="h-7 min-w-0 flex-1 rounded-lg border border-[var(--side-pill-border)] bg-[var(--side-bg)] px-2 text-[13px] text-[var(--side-text)] placeholder:text-[var(--side-muted)] focus:border-[var(--side-text)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={renaming}
                      aria-label={A.chatRenameSave}
                      title={A.chatRenameSave}
                      data-testid="oki-chat-rename-save"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--side-text)] text-[var(--side-bg)] transition-opacity hover:opacity-90 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={renaming}
                      onClick={cancelRename}
                      aria-label={A.chatRenameCancel}
                      title={A.chatRenameCancel}
                      data-testid="oki-chat-rename-cancel"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--side-muted)] transition-colors hover:bg-[var(--side-bg)] hover:text-[var(--side-text)] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </form>
                  {renameError && (
                    <p
                      role="alert"
                      data-testid="oki-chat-rename-error"
                      className="mt-1 px-2 text-[11px] text-[var(--side-muted)]"
                    >
                      {renameError}
                    </p>
                  )}
                </li>
              );
            }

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
                  {isActivityBusy ? (
                    <LoaderCircle
                      className="size-3.5 shrink-0 animate-spin text-[var(--side-muted)]"
                      aria-label="Выполняется"
                      data-testid="oki-chat-activity-indicator"
                    />
                  ) : isUnreadReady ? (
                    <span
                      className="w-2 h-2 shrink-0 rounded-full bg-blue-500"
                      aria-label="Готово"
                      data-testid="oki-chat-unread-dot"
                    />
                  ) : null}
                </button>
                {/* Действия с чатом: на телефоне видно всегда, на компьютере - при наведении, фокусе или открытом меню. */}
                <button
                  type="button"
                  onClick={(e) => openActionsMenu(it, e.currentTarget)}
                  aria-haspopup="menu"
                  aria-expanded={isMenuOpen}
                  aria-label={A.chatActions + ": " + (it.title || A.untitledChat)}
                  title={A.chatActions}
                  data-testid="oki-chat-actions"
                  className={cn(
                    "absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[var(--side-muted)] transition-opacity hover:bg-[var(--side-active)] hover:text-[var(--side-text)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:opacity-0 lg:group-hover:opacity-100",
                    isMenuOpen && "bg-[var(--side-active)] text-[var(--side-text)] lg:opacity-100",
                  )}
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {actionsMenu}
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
          <AlertDialogHeader>
            <AlertDialogTitle>{A.chatDeleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {A.chatDeleteText(confirmItem?.title || A.untitledChat)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-[13px] text-destructive" data-testid="oki-chat-delete-error">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel
              disabled={deleting}
              data-testid="oki-chat-delete-no"
              className="rounded-xl"
            >
              {A.chatDeleteNo}
            </AlertDialogCancel>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              data-testid="oki-chat-delete-yes"
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-destructive px-4 text-sm font-medium text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-50"
            >
              {A.chatDeleteYes}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
