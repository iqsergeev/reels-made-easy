import { useEffect, useRef, useState } from "react";
import { CheckCircle2, LifeBuoy, Loader2, MessageCircle, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { CHANGELOG } from "@/lib/changelog";
import { cn } from "@/lib/utils";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import type { SupportKind, SupportMessageItem } from "@/lib/support";

const CURRENT_APP_VERSION = CHANGELOG[0]?.version ?? "1.0";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function SupportChatSheet({
  open,
  onClose,
  initialMessages,
}: {
  open: boolean;
  onClose: () => void;
  /** Для тестов и превью можно передать предзагруженные сообщения. */
  initialMessages?: SupportMessageItem[];
}) {
  const t = useT();
  const { lang } = useLang();
  const [messages, setMessages] = useState<SupportMessageItem[]>(initialMessages ?? []);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [kind, setKind] = useState<SupportKind>("question");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || initialMessages) return;
    let alive = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch("/api/support/messages", {
          method: "GET",
          headers,
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as { ok?: boolean; messages?: SupportMessageItem[] };
        if (alive && Array.isArray(json.messages)) {
          setMessages(json.messages);
        }
      } catch {
        // Игнорируем временную ошибку истории, чат остаётся рабочим.
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, initialMessages]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, messages, sending]);

  if (!open) return null;

  const chips: Array<{ id: SupportKind; label: string }> = [
    { id: "question", label: t.supportChat.chipQuestion },
    { id: "feedback", label: t.supportChat.chipFeedback },
    { id: "bug", label: t.supportChat.chipBug },
  ];

  const placeholder =
    kind === "bug"
      ? t.supportChat.placeholderBug
      : kind === "feedback"
        ? t.supportChat.placeholderFeedback
        : t.supportChat.placeholderQuestion;

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);

    const optimisticUser: SupportMessageItem = {
      id: `tmp-${Date.now()}`,
      role: "user",
      kind,
      content: text,
      isObjectiveBug: false,
      escalated: false,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setDraft("");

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
          kind,
          page: typeof window !== "undefined" ? window.location.pathname + window.location.search : "",
          appVersion: CURRENT_APP_VERSION,
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
          lang: lang === "en" ? "en" : "ru",
        }),
      });
      if (!res.ok) throw new Error(`status_${res.status}`);
      const json = (await res.json()) as {
        ok?: boolean;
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
        className="absolute inset-0 cursor-default bg-black/50"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.supportChat.title}
        tabIndex={-1}
        className="absolute inset-0 flex flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(84vh,720px)] sm:w-[min(640px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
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

        {/* Quick chips */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 bg-muted/30 px-4 py-2.5 sm:px-6">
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
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-border bg-background text-foreground hover:border-emerald-500/50 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30",
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Messages */}
        <div
          ref={listRef}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6"
          data-testid="support-chat-messages"
        >
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{t.supportChat.loading}</span>
            </div>
          ) : null}

          {!loading && messages.length === 0 ? (
            <div className="max-w-[88%] rounded-2xl rounded-tl-sm border border-border bg-muted/50 px-4 py-3 text-[14px] leading-relaxed text-foreground">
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
                      ? "rounded-tr-sm bg-emerald-600 text-white"
                      : "rounded-tl-sm border border-border bg-muted/50 text-foreground",
                  )}
                >
                  {m.content}
                </div>
                {!isUser && m.escalated ? (
                  <span
                    data-testid="support-escalated-badge"
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300"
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
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-muted/50 px-4 py-2.5 text-[14px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{t.supportChat.sending}</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Error */}
        {error ? (
          <div className="shrink-0 px-4 pb-2 sm:px-6">
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
              {error}
            </p>
          </div>
        ) : null}

        {/* Composer + Telegram button */}
        <div className="shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-end gap-2"
          >
            <textarea
              ref={inputRef}
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={placeholder}
              data-testid="support-chat-input"
              className="max-h-32 min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5 text-[16px] leading-snug text-foreground placeholder:text-muted-foreground focus-visible:border-emerald-600 focus-visible:outline-none sm:text-[14px]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label={t.supportChat.send}
              data-testid="support-chat-send"
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-emerald-600 text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="size-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <a
              href={SUPPORT_TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="support-chat-telegram-link"
              className="inline-flex max-w-full items-center gap-2 truncate rounded-xl border border-border bg-card px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:border-emerald-600/50 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30"
            >
              <MessageCircle className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className="truncate">{t.supportChat.telegramButton}</span>
            </a>
            <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:inline">
              {SUPPORT_TELEGRAM_HANDLE}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
