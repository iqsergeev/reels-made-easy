import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, ChevronRight, Wand2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import { getChatHelpTurns } from "@/lib/onboarding-chat.functions";
import { HELP_TURN_PENDING_MS } from "@/lib/chat-help-turns";
import { getChatProactiveState, type ChatProactiveState } from "@/lib/chat-proactive.functions";
import {
  EMPTY_MEMORY,
  dismissHint,
  followUpChips,
  hintStorageKey,
  parseHintMemory,
  pickProactiveHint,
  starterQuestions,
  workshopStatus,
  type HintMemory,
  type ProactiveChip,
  type ProactiveFacts,
  type ProactiveHint,
} from "@/lib/chat-proactive";
import type { HelpAnswer } from "@/lib/cabinet-help";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { ChatSectionText } from "./ChatSectionText";
import { ChatHelpCard } from "./ChatHelpCard";
import { TypingDots } from "./OnboardingShell";
import { VoiceDictationButton } from "./VoiceDictationButton";

/** Ход разговора: сообщение человека и ответ помощника (сервер хранит их, перезагрузка не теряет). */
export type AssistantTurn = {
  id: string;
  at: number;
  user: string;
  answer?: HelpAnswer;
  pending?: boolean;
};

const MAX_LEN = 500;

const bubble = "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed";

function BotBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-start">
      <div className={cn(bubble, "rounded-bl-md bg-muted text-foreground")}>{children}</div>
    </div>
  );
}

function UserBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className={cn(bubble, "rounded-br-md bg-foreground text-background")}>{children}</div>
    </div>
  );
}

/**
 * «Чат» - отдельный раздел-помощник. Никаких шагов и обязательных вопросов: человек свободно
 * пишет, помощник отвечает и подсказывает, где что на платформе. Ролики собираются в «Цехе».
 */
export function AssistantChat({
  onOpenSection,
  onOpenCalendarDay,
  onReady,
  initialTurns,
  initialProactive,
  workshopInWork = 0,
}: {
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onReady?: (() => void) | undefined;
  /** Тесты: лента без сервера. */
  initialTurns?: AssistantTurn[];
  /** Тесты: состояние для проактивной подсказки без сервера (null - без подсказки). */
  initialProactive?: ChatProactiveState;
  /** Сколько роликов собирается в «Цехе» прямо сейчас (кабинет уже знает, новых запросов нет). */
  workshopInWork?: number;
}) {
  const t = useT();
  const { lang } = useLang();
  const A = t.assistantChat;
  const [turns, setTurns] = useState<AssistantTurn[]>(initialTurns ?? []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const readyRef = useRef(false);
  const [hint, setHint] = useState<ProactiveHint | null>(null);
  const hintMemRef = useRef<{ key: string; mem: HintMemory } | null>(null);
  const [facts, setFacts] = useState<ProactiveFacts | null>(null);
  // Человек уже написал в этой сессии: вместо проактивной подсказки - шаги, продолжающие разговор.
  const [talked, setTalked] = useState(false);

  // Проактивная подсказка: одна, по состоянию аккаунта, не чаще раза в сутки или смены состояния.
  useEffect(() => {
    let alive = true;
    const apply = (state: ChatProactiveState) => {
      if (!alive || !state) return;
      const key = hintStorageKey(state.userId);
      let stored: HintMemory = EMPTY_MEMORY;
      try {
        stored = parseHintMemory(window.localStorage.getItem(key));
      } catch {
        // Приватный режим без localStorage - память только на эту вкладку.
      }
      setFacts(state.facts);
      const res = pickProactiveHint(state.facts, stored, Date.now(), lang);
      hintMemRef.current = { key, mem: res.memory };
      saveHintMemory(key, res.memory);
      setHint(res.hint);
    };
    if (initialProactive !== undefined) apply(initialProactive);
    else
      void Promise.resolve()
        .then(() => getChatProactiveState())
        .then(apply)
        .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeHint = () => {
    const cur = hintMemRef.current;
    if (hint && cur) {
      const mem = dismissHint(cur.mem, hint.id);
      hintMemRef.current = { key: cur.key, mem };
      saveHintMemory(cur.key, mem);
    }
    setHint(null);
  };

  const onChip = (chip: ProactiveChip) => {
    closeHint();
    if (chip.kind === "section") onOpenSection?.(chip.section);
    else send(chip.question);
  };

  const ready = useCallback(() => {
    if (readyRef.current) return;
    readyRef.current = true;
    onReady?.();
  }, [onReady]);

  // Сохранённый разговор: после перезагрузки лента та же, недописанный ответ дождёмся.
  useEffect(() => {
    if (initialTurns) {
      ready();
      return;
    }
    let alive = true;
    void Promise.resolve()
      .then(() => getChatHelpTurns())
      .then((res) => {
        if (!alive) return;
        const now = Date.now();
        const saved: AssistantTurn[] = (res?.helpTurns ?? []).map((x) => ({
          id: x.id,
          at: x.at,
          user: x.user,
          ...(x.answer ? { answer: x.answer } : {}),
          ...(!x.answer && now - x.at < HELP_TURN_PENDING_MS ? { pending: true } : {}),
        }));
        setTurns((cur) => [...saved, ...cur.filter((c) => !saved.some((s) => s.id === c.id))].sort((a, b) => a.at - b.at));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) ready();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ответ ещё пишется на сервере (перезагрузили посреди ответа) - раз в 3 секунды спрашиваем.
  const hasPending = turns.some((x) => x.pending && !busy);
  useEffect(() => {
    if (!hasPending) return;
    const id = window.setInterval(() => {
      void Promise.resolve()
        .then(() => getChatHelpTurns())
        .then((res) => {
          const server = res?.helpTurns ?? [];
          const now = Date.now();
          setTurns((cur) =>
            cur.map((x) => {
              if (!x.pending) return x;
              const got = server.find((s) => s.id === x.id);
              if (got?.answer) return { ...x, answer: got.answer, pending: false };
              return now - x.at > HELP_TURN_PENDING_MS ? { ...x, pending: false } : x;
            }),
          );
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [hasPending]);

  // Новое сообщение - вниз ленты.
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
  }, [turns]);

  const send = (value?: string) => {
    const v = (value ?? text).trim().slice(0, MAX_LEN);
    if (!v || busy) return;
    setText("");
    setTalked(true);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = Date.now();
    setTurns((cur) => [...cur, { id, at, user: v, pending: true }]);
    setBusy(true);
    const finish = (answer: HelpAnswer) =>
      setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer } : x)));
    void (async () => {
      try {
        const res = await askCabinetHelp({
          data: { question: v, context: { section: "chat" }, turn: { id, at, section: "chat", keep: true } },
        });
        finish(res.ok ? res.answer : { kind: "text", text: res.error || A.error });
      } catch {
        finish({ kind: "text", text: A.error });
      } finally {
        setBusy(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    })();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const empty = turns.length === 0;
  const starters = useMemo(
    () => starterQuestions(facts, lang, Date.now()) ?? A.suggestions,
    [facts, lang, A.suggestions],
  );
  const lastTurn = turns[turns.length - 1];
  const showHint = Boolean(hint) && !talked && !turns.some((x) => x.pending);
  const showFollowUps = Boolean(lastTurn?.answer) && !busy && !showHint;
  const followUps = useMemo(
    () => (showFollowUps ? followUpChips(facts, turns.map((x) => x.user), lang, Date.now()) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showFollowUps, facts, lang, turns.length],
  );
  const status = workshopStatus(facts, workshopInWork);
  const W = A.workshop;
  const statusText =
    status.kind === "building"
      ? W.building(status.n)
      : status.kind === "awaiting"
        ? W.awaiting(status.n)
        : status.kind === "ready"
          ? W.ready(status.n)
          : status.kind === "noBackings"
            ? W.noBackings
            : status.kind === "noReels"
              ? W.noReels
              : W.idle;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[680px] flex-1 flex-col" data-testid="assistant-chat">
      {/* Закреплённый переход в «Цех»: вне прокручиваемой ленты, не уезжает с перепиской и не касается поля ввода. */}
      <div className="mx-auto w-full max-w-[640px] shrink-0 px-4 pb-1 pt-2" data-testid="assistant-workshop">
        <button
          type="button"
          onClick={() => onOpenSection?.("studio")}
          aria-label={W.aria}
          data-testid="assistant-workshop-link"
          data-status={status.kind}
          className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-3 py-1.5 text-left shadow-sm transition-colors hover:bg-muted"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
            <Wand2 className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold leading-tight text-foreground">{W.title}</span>
            <span className="block truncate text-[12.5px] leading-tight text-muted-foreground" data-testid="assistant-workshop-status">
              {statusText}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[13px] font-medium text-foreground">
            {W.open}
            <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        </button>
      </div>
      <div
        ref={feedRef}
        data-testid="assistant-feed"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-4 pt-4"
        aria-live="polite"
      >
        <BotBubble>
          <span data-testid="assistant-greeting">
            <ChatSectionText text={A.greeting} onOpen={onOpenSection} />
          </span>
        </BotBubble>
        {empty && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={A.suggestionsLabel} data-testid="assistant-suggestions">
            {starters.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                disabled={busy}
                className="min-h-10 max-w-full cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((turn) => (
          <div key={turn.id} className="space-y-2" data-testid="assistant-turn">
            <UserBubble>{turn.user}</UserBubble>
            {turn.answer ? (
              <>
                <BotBubble>
                  <ChatSectionText
                    text={turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text}
                    onOpen={onOpenSection}
                  />
                </BotBubble>
                {turn.answer.kind === "cards" && (
                  <ChatHelpCard answer={turn.answer} {...(onOpenCalendarDay ? { onOpenCalendar: onOpenCalendarDay } : {})} />
                )}
              </>
            ) : turn.pending ? (
              <TypingDots label={A.typing} />
            ) : (
              <BotBubble>{A.error}</BotBubble>
            )}
          </div>
        ))}
        {followUps.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={A.followUpsLabel} data-testid="assistant-followups">
            {followUps.map((chip, i) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => (chip.kind === "section" ? onOpenSection?.(chip.section) : send(chip.question))}
                disabled={busy}
                data-chip={chip.kind === "section" ? `section:${chip.section}` : "ask"}
                className={cn(
                  "min-h-10 max-w-full cursor-pointer whitespace-normal break-words rounded-full px-3.5 py-1.5 text-left text-[14px] font-medium transition-colors disabled:opacity-50",
                  i === 0
                    ? "bg-foreground text-background hover:opacity-90"
                    : "border border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
        {hint && showHint && (
          <div className="space-y-2" data-testid="assistant-proactive" data-hint={hint.id}>
            <div className="flex items-start justify-start gap-1">
              <div className={cn(bubble, "rounded-bl-md bg-muted text-foreground")}>{hint.text}</div>
              <button
                type="button"
                onClick={closeHint}
                aria-label={A.hintDismiss}
                title={A.hintDismiss}
                data-testid="assistant-proactive-dismiss"
                className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={A.hintChipsLabel} data-testid="assistant-proactive-chips">
              {hint.chips.map((chip, i) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => onChip(chip)}
                  disabled={busy}
                  data-chip={chip.kind === "section" ? `section:${chip.section}` : "ask"}
                  className={cn(
                    "min-h-11 max-w-full cursor-pointer whitespace-normal break-words rounded-full px-4 py-2 text-left text-[14px] font-medium transition-colors disabled:opacity-50",
                    i === 0
                      ? "bg-foreground text-background hover:opacity-90"
                      : "border border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {chip.label}
                </button>
              ))}
              <button
                type="button"
                onClick={closeHint}
                className="min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
              >
                {A.hintLater}
              </button>
            </div>
          </div>
        )}
      </div>
      <div
        data-testid="assistant-composer"
        className="shrink-0 bg-background px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 sm:px-4"
      >
        <form
          className="flex min-w-0 items-end gap-1 rounded-3xl border border-border bg-card p-1.5 pl-4 shadow-sm focus-within:border-foreground/30"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={inputRef}
            data-testid="assistant-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            rows={1}
            maxLength={MAX_LEN}
            placeholder={A.placeholder}
            aria-label={A.placeholder}
            className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-snug text-foreground outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted-foreground"
          />
          <VoiceDictationButton value={text} onChange={setText} />
          <button
            type="submit"
            aria-label={A.send}
            data-testid="assistant-send"
            disabled={busy || !text.trim()}
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="size-5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}

function saveHintMemory(key: string, mem: HintMemory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(mem));
  } catch {
    // Нет localStorage - не страшно, подсказка просто не запомнится.
  }
}
