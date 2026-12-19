import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ImagePlus,
  LifeBuoy,
  Loader2,
  MessageCircle,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Ticket,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { CHANGELOG } from "@/lib/changelog";
import { cn } from "@/lib/utils";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import {
  SUPPORT_ATTACHMENT_MAX_COUNT,
  formatTicketNumber,
  validateSupportAttachmentMeta,
  type SupportAttachment,
  type SupportCategory,
  type SupportMessageItem,
  type SupportTicketItem,
  type SupportTicketStatus,
} from "@/lib/support";

const CURRENT_APP_VERSION = CHANGELOG[0]?.version ?? "1.0";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type PendingSupportScreenshot = {
  id: string;
  previewUrl: string;
  name: string;
  uploading: boolean;
  attachment?: SupportAttachment | undefined;
};

type SheetView = "tickets" | "new" | "detail";

function formatShortDate(iso: string, lang: "ru" | "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return "";
  }
}

export function SupportChatSheet({
  open,
  onClose,
  initialMessages,
  initialTickets,
  initialView,
  initialActiveTicket,
  initialPendingAttachments,
}: {
  open: boolean;
  onClose: () => void;
  /** Для тестов и превью можно передать предзагруженные сообщения. */
  initialMessages?: SupportMessageItem[];
  /** Для тестов и превью можно передать предзагруженные тикеты. */
  initialTickets?: SupportTicketItem[];
  initialView?: SheetView;
  initialActiveTicket?: SupportTicketItem | null;
  initialPendingAttachments?: PendingSupportScreenshot[];
}) {
  const t = useT();
  const { lang } = useLang();
  const defaultView: SheetView =
    initialView ??
    (initialActiveTicket
      ? "detail"
      : initialMessages !== undefined
        ? "new"
        : "tickets");

  const [view, setView] = useState<SheetView>(defaultView);
  const [tickets, setTickets] = useState<SupportTicketItem[]>(initialTickets ?? []);
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(
    initialActiveTicket ?? null,
  );
  const [messages, setMessages] = useState<SupportMessageItem[]>(initialMessages ?? []);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [kind, setKind] = useState<SupportCategory>("bug");
  const [draft, setDraft] = useState("");
  const [pendingShots, setPendingShots] = useState<PendingSupportScreenshot[]>(
    initialPendingAttachments ?? [],
  );
  const [dragging, setDragging] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxUrl) setLightboxUrl(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, lightboxUrl]);

  useEffect(() => {
    if (!open || initialTickets !== undefined || initialMessages !== undefined) return;
    let alive = true;
    setLoadingTickets(true);
    setError(null);
    void (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch("/api/support/tickets", {
          method: "GET",
          headers,
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as { ok?: boolean; tickets?: SupportTicketItem[] };
        if (alive && Array.isArray(json.tickets)) {
          setTickets(json.tickets);
        }
      } catch {
        // Игнорируем временную ошибку списка, создание тикета остаётся рабочим.
      } finally {
        if (alive) setLoadingTickets(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, initialTickets, initialMessages]);

  useEffect(() => {
    if (!open || view === "tickets") return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, view, messages, sending]);

  if (!open) return null;

  const categoryLabel = (c: SupportCategory): string => {
    if (c === "bug") return t.supportChat.chipBug;
    if (c === "suggestion") return t.supportChat.chipSuggestion;
    return t.supportChat.chipQuestion;
  };

  const statusLabel = (s: SupportTicketStatus): string => {
    if (s === "in_progress") return t.supportChat.statusInProgress;
    if (s === "resolved") return t.supportChat.statusResolved;
    if (s === "closed") return t.supportChat.statusClosed;
    return t.supportChat.statusNew;
  };

  const statusBadgeClass = (s: SupportTicketStatus): string => {
    if (s === "new") {
      return "border-foreground bg-foreground text-background";
    }
    if (s === "in_progress") {
      return "border-foreground/40 bg-muted text-foreground";
    }
    return "border-border bg-card text-muted-foreground";
  };

  const chips: Array<{ id: SupportCategory; label: string }> = [
    { id: "bug", label: t.supportChat.chipBug },
    { id: "question", label: t.supportChat.chipQuestion },
    { id: "suggestion", label: t.supportChat.chipSuggestion },
  ];

  const placeholder =
    view === "detail"
      ? t.supportChat.placeholderReply
      : kind === "bug"
        ? t.supportChat.placeholderBug
        : kind === "suggestion"
          ? t.supportChat.placeholderSuggestion
          : t.supportChat.placeholderQuestion;

  async function openTicket(ticket: SupportTicketItem) {
    setActiveTicket(ticket);
    setView("detail");
    setError(null);
    setMessages([]);
    setPendingShots([]);
    setLoadingMessages(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/support/messages?ticketId=${encodeURIComponent(ticket.id)}`, {
        method: "GET",
        headers,
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        ticket?: SupportTicketItem;
        messages?: SupportMessageItem[];
      };
      if (json.ticket) setActiveTicket(json.ticket);
      if (Array.isArray(json.messages)) setMessages(json.messages);
    } catch {
      // Оставляем экран открытым, пользователь может дописать сообщение.
    } finally {
      setLoadingMessages(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setError(null);

    const remaining = SUPPORT_ATTACHMENT_MAX_COUNT - pendingShots.length;
    if (remaining <= 0) {
      setError(t.supportChat.errorMaxFiles);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      setError(t.supportChat.errorMaxFiles);
    }

    for (const file of toProcess) {
      const check = validateSupportAttachmentMeta({
        mimeType: file.type,
        sizeBytes: file.size,
      });
      if (!check.ok) {
        setError(
          check.error === "too_large"
            ? t.supportChat.errorFileSize
            : t.supportChat.errorFileType,
        );
        continue;
      }

      const tempId = `shot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : "";

      setPendingShots((prev) => [
        ...prev,
        {
          id: tempId,
          previewUrl,
          name: file.name || "screenshot.png",
          uploading: true,
        },
      ]);

      try {
        const headers = await authHeaders();
        const form = new FormData();
        form.append("file", file, file.name || "screenshot.png");

        const res = await fetch("/api/support/upload", {
          method: "POST",
          headers,
          body: form,
        });
        if (!res.ok) throw new Error(`upload_${res.status}`);
        const json = (await res.json()) as { ok?: boolean; attachment?: SupportAttachment };
        if (!json.ok || !json.attachment) throw new Error("upload_invalid");

        const uploaded = json.attachment;
        setPendingShots((prev) =>
          prev.map((item) =>
            item.id === tempId
              ? {
                  ...item,
                  uploading: false,
                  previewUrl: item.previewUrl || uploaded.url,
                  attachment: uploaded,
                }
              : item,
          ),
        );
      } catch {
        setError(t.supportChat.errorUpload);
        setPendingShots((prev) => prev.filter((item) => item.id !== tempId));
      }
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item && item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void uploadFiles(imageFiles);
    }
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (view === "tickets") return;
    e.preventDefault();
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    if (view === "tickets") return;
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files.length > 0) {
      void uploadFiles(files);
    }
  }

  function removePendingShot(id: string) {
    setPendingShots((prev) => prev.filter((item) => item.id !== id));
  }

  const readyAttachments = pendingShots
    .map((s) => s.attachment)
    .filter((a): a is SupportAttachment => Boolean(a));
  const anyUploading = pendingShots.some((s) => s.uploading);
  const canSend =
    !sending && !anyUploading && (draft.trim().length > 0 || readyAttachments.length > 0);

  async function handleSend() {
    const text = draft.trim();
    if (!canSend) return;
    setSending(true);
    setError(null);

    const sendingAttachments = readyAttachments;
    const currentTicketId = view === "detail" && activeTicket ? activeTicket.id : null;
    const currentKind = view === "detail" && activeTicket ? activeTicket.kind : kind;

    const optimisticUser: SupportMessageItem = {
      id: `tmp-${Date.now()}`,
      ticketId: currentTicketId,
      role: "user",
      kind: currentKind,
      content: text || (lang === "en" ? "Attached screenshot" : "Прикреплён скриншот"),
      isObjectiveBug: false,
      escalated: false,
      ...(sendingAttachments.length > 0 ? { attachments: sendingAttachments } : {}),
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setDraft("");
    setPendingShots([]);

    try {
      const headers = await authHeaders();
      const res = await fetch("/api/support/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          text,
          kind: currentKind,
          ticketId: currentTicketId,
          attachments: sendingAttachments,
          page:
            typeof window !== "undefined"
              ? window.location.pathname + window.location.search
              : "",
          appVersion: CURRENT_APP_VERSION,
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
          lang: lang === "en" ? "en" : "ru",
        }),
      });
      if (!res.ok) throw new Error(`status_${res.status}`);
      const json = (await res.json()) as {
        ok?: boolean;
        ticket?: SupportTicketItem | null;
        userMessage?: SupportMessageItem;
        assistantMessage?: SupportMessageItem;
      };

      setMessages((prev) => {
        const withoutTmp = prev.filter((m) => m.id !== optimisticUser.id);
        const next: SupportMessageItem[] = [...withoutTmp];
        if (json.userMessage) next.push(json.userMessage);
        else next.push(optimisticUser);
        if (json.assistantMessage) next.push(json.assistantMessage);
        return next;
      });

      if (json.ticket) {
        const savedTicket = json.ticket;
        setActiveTicket(savedTicket);
        setView("detail");
        setTickets((prev) => {
          const rest = prev.filter((tItem) => tItem.id !== savedTicket.id);
          return [savedTicket, ...rest];
        });
      }
    } catch {
      setError(t.supportChat.errorSend);
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setDraft(text);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[110] overflow-x-hidden" data-testid="support-chat-sheet">
      <button
        type="button"
        aria-label={t.supportChat.close}
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-black/60"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.supportChat.title}
        tabIndex={-1}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="absolute inset-0 flex flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(86vh,760px)] sm:w-[min(660px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border"
      >
        {/* Drag overlay */}
        {dragging ? (
          <div className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-foreground/40 bg-card/95 text-foreground">
            <ImagePlus className="size-7 text-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">{t.supportChat.dropHint}</p>
          </div>
        ) : null}

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border bg-card text-foreground">
              <LifeBuoy className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-semibold leading-5 text-foreground">
                {t.supportChat.title}
              </h2>
              <p className="truncate text-[12px] leading-4 text-muted-foreground">
                {t.supportChat.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.supportChat.close}
            data-testid="support-chat-close"
            className={cn(
              "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              sheetCloseFocusClass,
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation tabs: Мои тикеты / Новый тикет */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              data-testid="support-tab-tickets"
              onClick={() => {
                setView("tickets");
                setError(null);
              }}
              className={cn(
                "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
                view === "tickets"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <Ticket className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.supportChat.tabTickets}</span>
              {tickets.length > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums leading-none",
                    view === "tickets"
                      ? "bg-background/15 text-background"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {tickets.length}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              data-testid="support-tab-new"
              onClick={() => {
                setView("new");
                setActiveTicket(null);
                setMessages([]);
                setPendingShots([]);
                setError(null);
              }}
              className={cn(
                "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
                view === "new"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.supportChat.tabNewTicket}</span>
            </button>
          </div>
        </div>

        {/* Subheader for Ticket Detail OR Category chips for New Ticket */}
        {view === "detail" && activeTicket ? (
          <div
            data-testid="support-ticket-header"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-4 py-2.5 sm:px-6"
          >
            <button
              type="button"
              data-testid="support-back-to-tickets"
              onClick={() => {
                setView("tickets");
                setError(null);
              }}
              className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.supportChat.backToTickets}</span>
            </button>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span
                data-testid="support-active-ticket-number"
                className="text-[13px] font-semibold tabular-nums text-foreground"
              >
                {formatTicketNumber(activeTicket.ticketNumber)}
              </span>
              <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                {categoryLabel(activeTicket.kind)}
              </span>
              <span
                data-testid="support-active-ticket-status"
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  statusBadgeClass(activeTicket.status),
                )}
              >
                {statusLabel(activeTicket.status)}
              </span>
            </div>
          </div>
        ) : null}

        {view === "new" ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2.5 sm:px-6">
            {chips.map((chip) => {
              const active = kind === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`support-chip-${chip.id}`}
                  onClick={() => {
                    setKind(chip.id);
                    inputRef.current?.focus();
                  }}
                  className={cn(
                    "inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Main Body: Ticket List OR Messages */}
        {view === "tickets" ? (
          <div
            data-testid="support-tickets-list"
            className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6"
          >
            {loadingTickets ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{t.supportChat.loading}</span>
              </div>
            ) : null}

            {!loadingTickets && tickets.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-5 text-center">
                <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-2xl bg-muted text-foreground">
                  <Ticket className="size-5" aria-hidden="true" />
                </div>
                <p className="text-[15px] font-semibold text-foreground">
                  {t.supportChat.emptyTicketsTitle}
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                  {t.supportChat.emptyTicketsBody}
                </p>
                <button
                  type="button"
                  data-testid="support-create-first-ticket"
                  onClick={() => setView("new")}
                  className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{t.supportChat.createFirstTicket}</span>
                </button>
              </div>
            ) : null}

            {tickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                data-testid={`support-ticket-row-${ticket.id}`}
                onClick={() => void openTicket(ticket)}
                className="flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-muted/60"
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-semibold tabular-nums text-foreground">
                      {formatTicketNumber(ticket.ticketNumber)}
                    </span>
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {categoryLabel(ticket.kind)}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                      statusBadgeClass(ticket.status),
                    )}
                  >
                    {statusLabel(ticket.status)}
                  </span>
                </div>
                <p className="line-clamp-2 break-words text-[14px] font-medium leading-snug text-foreground">
                  {ticket.summary || ticket.lastMessagePreview}
                </p>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
                  <span className="truncate">{formatShortDate(ticket.updatedAt, lang)}</span>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      {ticket.messageCount}
                    </span>
                    {ticket.attachmentCount > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <Paperclip className="size-3.5" aria-hidden="true" />
                        {ticket.attachmentCount}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div
            ref={listRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6"
            data-testid="support-chat-messages"
          >
            {loadingMessages ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{t.supportChat.loadingTicket}</span>
              </div>
            ) : null}

            {!loadingMessages && messages.length === 0 ? (
              <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-3 text-[14px] leading-relaxed text-foreground">
                {t.supportChat.welcome}
              </div>
            ) : null}

            {messages.map((m) => {
              const isUser = m.role === "user";
              return (
                <div
                  key={m.id}
                  className={cn("flex flex-col gap-1.5", isUser ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[88%] break-words whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed",
                      isUser
                        ? "rounded-tr-sm bg-muted text-foreground"
                        : "rounded-tl-sm border border-border bg-card text-foreground",
                    )}
                  >
                    {m.content}
                    {m.attachments && m.attachments.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {m.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            data-testid="support-message-attachment"
                            aria-label={`${t.supportChat.openImage}: ${att.name}`}
                            onClick={() => setLightboxUrl({ url: att.url, name: att.name })}
                            className="group relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-border bg-background"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="size-full object-cover transition-opacity group-hover:opacity-90"
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {!isUser && m.escalated ? (
                    <span
                      data-testid="support-escalated-badge"
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground"
                    >
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                      {t.supportChat.escalatedBadge}
                    </span>
                  ) : null}
                </div>
              );
            })}

            {sending ? (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-2.5 text-[14px] text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{t.supportChat.sending}</span>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Error */}
        {error ? (
          <div className="shrink-0 px-4 pb-2 sm:px-6">
            <p
              data-testid="support-chat-error"
              className="rounded-xl border border-destructive/40 bg-card px-3 py-2 text-[13px] text-destructive"
            >
              {error}
            </p>
          </div>
        ) : null}

        {/* Footer: Composer (in new/detail) OR Telegram shortcut (in tickets) */}
        <div className="shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6">
          {view !== "tickets" ? (
            <>
              {/* Pending screenshot previews */}
              {pendingShots.length > 0 ? (
                <div
                  data-testid="support-pending-attachments"
                  className="mb-2.5 flex flex-wrap items-center gap-2"
                >
                  {pendingShots.map((shot) => (
                    <div
                      key={shot.id}
                      className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-border bg-card"
                    >
                      {shot.previewUrl ? (
                        <img
                          src={shot.previewUrl}
                          alt={shot.name}
                          className="size-full object-cover"
                        />
                      ) : null}
                      {shot.uploading ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/75">
                          <Loader2 className="size-4 animate-spin text-foreground" aria-hidden="true" />
                        </div>
                      ) : null}
                      <button
                        type="button"
                        aria-label={t.supportChat.removeAttachment}
                        data-testid={`support-attachment-remove-${shot.id}`}
                        onClick={() => removePendingShot(shot.id)}
                        className="absolute right-0.5 top-0.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-full bg-background/90 text-foreground hover:bg-foreground hover:text-background"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-end gap-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  data-testid="support-file-input"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (files.length > 0) void uploadFiles(files);
                  }}
                />
                <button
                  type="button"
                  disabled={sending || pendingShots.length >= SUPPORT_ATTACHMENT_MAX_COUNT}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={t.supportChat.attachButton}
                  title={t.supportChat.attachButton}
                  data-testid="support-attach-button"
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-border bg-card text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImagePlus className="size-4" aria-hidden="true" />
                </button>
                <textarea
                  ref={inputRef}
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={placeholder}
                  data-testid="support-chat-input"
                  className="max-h-32 min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-border bg-card px-3.5 py-2.5 text-[16px] leading-snug text-foreground placeholder:text-muted-foreground focus-visible:border-foreground/40 focus-visible:outline-none sm:text-[14px]"
                />
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label={t.supportChat.send}
                  data-testid="support-chat-send"
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="size-4" aria-hidden="true" />
                </button>
              </form>
              <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">
                {t.supportChat.attachHint}
              </p>
            </>
          ) : null}

          <div className={cn("flex items-center justify-between gap-2", view !== "tickets" ? "mt-2" : "")}>
            <a
              href={SUPPORT_TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="support-chat-telegram-link"
              className="inline-flex max-w-full items-center gap-2 truncate rounded-xl border border-border bg-card px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <MessageCircle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{t.supportChat.telegramButton}</span>
            </a>
            <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:inline">
              {SUPPORT_TELEGRAM_HANDLE}
            </span>
          </div>
        </div>
      </div>

      {/* Lightbox for full-size screenshot view */}
      {lightboxUrl ? (
        <div
          data-testid="support-lightbox"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label={t.supportChat.closePreview}
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-muted"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl border border-border object-contain"
          />
        </div>
      ) : null}
    </div>
  );
}
