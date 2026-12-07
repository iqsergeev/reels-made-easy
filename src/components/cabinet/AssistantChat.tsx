import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { askCabinetHelpMaybeVoice } from "@/lib/oki-voice-help-client";
import { isPendingOkiVoiceTurn } from "@/lib/oki-voice-client";
import { getChatHelpTurns } from "@/lib/onboarding-chat.functions";
import { HELP_TURN_PENDING_MS } from "@/lib/chat-help-turns";
import { getChatProactiveState, type ChatProactiveState } from "@/lib/chat-proactive.functions";
import {
  EMPTY_MEMORY,
  dismissHint,
  hintStorageKey,
  parseHintMemory,
  pickProactiveHint,
  type HintMemory,
  type ProactiveChip,
  type ProactiveHint,
} from "@/lib/chat-proactive";
import { fallbackHelpText, type HelpAnswer } from "@/lib/cabinet-help";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { ChatSectionText } from "./ChatSectionText";
import { ChatHelpCard } from "./ChatHelpCard";
import { TypingDots } from "./OnboardingShell";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { OkiAutoplayToggle, OkiSpeakButton, OkiTalkButton } from "./OkiVoiceControls";
import { OkiVoiceBar } from "./OkiVoiceBar";
import { getAuthorUnpackBrief } from "@/lib/author-unpack.functions";
import { OKI_AVATAR } from "@/lib/author-unpack";
import { OkiSalesCard } from "./OkiSalesCard";
import { OkiWelcome } from "./OkiWelcome";
import { parseWelcome, shouldWelcome, welcomeStorageKey } from "@/lib/oki-welcome";
import { OkiFeedbackCard } from "./OkiFeedbackCard";
import { lastVisitedSection } from "@/lib/oki-feedback";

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

function BotBubble({
  children,
  speech,
  autoPlayToken,
}: {
  children: React.ReactNode;
  speech?: string;
  autoPlayToken?: string;
}) {
  return (
    <div className="flex min-w-0 items-end justify-start gap-1">
      <div className={cn(bubble, "rounded-bl-md bg-muted text-foreground")}>{children}</div>
      {speech ? <OkiSpeakButton text={speech} {...(autoPlayToken ? { autoPlayToken } : {})} /> : null}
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

/** Однострочное поле, которое растёт вместе с текстом, не выше max (px). */
function resizeComposerInput(el: HTMLTextAreaElement | null, max = 128) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${Math.min(el.scrollHeight, max)}px`;
}

export function AssistantChat({
  onOpenSection,
  onOpenCalendarDay,
  onReady,
  initialTurns,
  initialProactive,
}: {
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onReady?: (() => void) | undefined;
  /** Тесты: лента без сервера. */
  initialTurns?: AssistantTurn[];
  /** Тесты: состояние для проактивной подсказки без сервера (null - без подсказки). */
  initialProactive?: ChatProactiveState;
}) {
  const t = useT();
  const A = t.assistantChat;
  const [turns, setTurns] = useState<AssistantTurn[]>(initialTurns ?? []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const readyRef = useRef(false);
  const [hint, setHint] = useState<ProactiveHint | null>(null);
  /** OKI сам зовёт на «Распаковку», пока профиль автора не подтверждён (1.235). */
  const [oki, setOki] = useState<{ started: boolean; userId: string; welcome: boolean } | null>(null);
  /** Приглашение OKI и проактивная подсказка уже решили, показываться ли: только потом можно мягко говорить про платное. */
  const [okiReady, setOkiReady] = useState(false);
  const [hintReady, setHintReady] = useState(false);
  useEffect(() => {
    if (initialTurns) return;
    let alive = true;
    void Promise.resolve()
      .then(() => getAuthorUnpackBrief())
      .then((r) => {
        if (!alive || !r?.show) return;
        let mem = parseWelcome(null);
        try {
          mem = parseWelcome(window.localStorage.getItem(welcomeStorageKey(r.userId)));
        } catch {
          // Приватный режим: память только на эту вкладку.
        }
        setOki({ started: r.started, userId: r.userId, welcome: shouldWelcome(mem, r, Date.now()) });
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setOkiReady(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hintMemRef = useRef<{ key: string; mem: HintMemory } | null>(null);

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
      const res = pickProactiveHint(state.facts, stored, Date.now());
      hintMemRef.current = { key, mem: res.memory };
      saveHintMemory(key, res.memory);
      setHint(res.hint);
    };
    if (initialProactive !== undefined) apply(initialProactive);
    else
      void Promise.resolve()
        .then(() => getChatProactiveState())
        .then(apply)
        .catch(() => {})
        .finally(() => {
          if (alive) setHintReady(true);
        });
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
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = Date.now();
    setTurns((cur) => [...cur, { id, at, user: v, pending: true }]);
    setBusy(true);
    const finish = (answer: HelpAnswer) =>
      setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer } : x)));
    void (async () => {
      try {
        const voice = isPendingOkiVoiceTurn();
        const res = await askCabinetHelpMaybeVoice({
          question: v,
          context: { section: "chat" },
          turn: { id, at, section: "chat", keep: true },
          voice,
          autoPlayToken: id,
        });
        finish(res.ok ? res.answer : { kind: "text", text: res.error || A.error });
      } catch {
        // Запрос не дошёл до сервера (связь, устаревшая вкладка): всё равно даём полезные шаги.
        finish({ kind: "text", text: fallbackHelpText(v) });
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
  useEffect(() => {
    resizeComposerInput(inputRef.current);
  }, [text]);


  const empty = turns.length === 0;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[680px] flex-1 flex-col" data-testid="assistant-chat">
      <div
        ref={feedRef}
        data-testid="assistant-feed"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-4 pt-4"
        aria-live="polite"
      >
        {oki && oki.welcome && (
          <OkiWelcome userId={oki.userId} variant="chat" onOpenSection={onOpenSection} onHide={() => setOki(null)} />
        )}
        {oki && !oki.welcome && (
          <div className="space-y-2" data-testid="assistant-oki">
            <div className="flex min-w-0 items-end gap-2">
              <img src={OKI_AVATAR} alt="OKI" width={32} height={32} className="size-8 shrink-0 rounded-full border border-border object-cover" />
              <div className={cn(bubble, "rounded-bl-md bg-muted text-foreground")}>
                {oki.started
                  ? "Это OKI. Мы не закончили знакомство - осталось пару вопросов, и я начну писать хуки и сценарии прямо под тебя."
                  : "Если захочешь, познакомимся: я задам 7 простых вопросов о тебе и твоих клиентах, а потом напишу хуки и сценарии роликов под тебя."}
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2 pl-10">
              <button
                type="button"
                onClick={() => onOpenSection?.("unpack")}
                data-testid="assistant-oki-start"
                className="min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {oki.started ? "Продолжить распаковку" : "Начать распаковку"}
              </button>
              <button
                type="button"
                onClick={() => setOki(null)}
                className="min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
              >
                {A.hintLater}
              </button>
            </div>
          </div>
        )}
        {/* Одно приветствие: пока говорит OKI, общего «Я помощник xReels» нет. */}
        {!oki && (
          <BotBubble speech={A.greeting}>
            <span data-testid="assistant-greeting">
              <ChatSectionText text={A.greeting} onOpen={onOpenSection} />
            </span>
          </BotBubble>
        )}
        {empty && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={A.suggestionsLabel} data-testid="assistant-suggestions">
            {A.suggestions.map((s) => (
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
                <BotBubble
                  speech={turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text}
                  autoPlayToken={turn.id}
                >
                  <ChatSectionText
                    text={turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text}
                    onOpen={onOpenSection}
                  />
                </BotBubble>
                {turn.answer.kind === "cards" && (
                  <ChatHelpCard answer={turn.answer} {...(onOpenCalendarDay ? { onOpenCalendar: onOpenCalendarDay } : {})} />
                )}
                {turn.answer.kind === "ask_act" && turns[turns.length - 1]?.id === turn.id && (
                  <div className="flex min-w-0 flex-wrap gap-2 pl-10" role="group" aria-label={t.okiAct.question} data-testid="oki-act-choices">
                    <button
                      type="button"
                      data-testid="oki-act-self"
                      disabled={busy}
                      onClick={() => send(t.okiAct.self)}
                      className="min-h-11 max-w-full cursor-pointer rounded-full border border-border bg-background px-4 py-2 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      {t.okiAct.self}
                    </button>
                    <button
                      type="button"
                      data-testid="oki-act-oki"
                      disabled={busy}
                      onClick={() => send(t.okiAct.oki)}
                      className="min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-colors hover:opacity-90 disabled:opacity-50"
                    >
                      {t.okiAct.oki}
                    </button>
                  </div>
                )}
              </>
            ) : turn.pending ? (
              <TypingDots label={A.typing} />
            ) : (
              <BotBubble>{A.error}</BotBubble>
            )}
          </div>
        ))}
        {/* Пока на экране приглашение OKI на распаковку, подсказку «Давай начнём с распаковки» не показываем (1.237). */}
        {hint && !(oki && hint.id === "direction") && !turns.some((x) => x.pending) && (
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
        {/* Мягкая продажа платной: только после подтверждённого профиля, не вместе с другой подсказкой, не чаще раза в сутки. */}
        {!initialTurns && okiReady && hintReady && !oki && !hint && !turns.some((x) => x.pending) && (
          <OkiSalesCard point="chat" onOpenSubscription={() => onOpenSection?.("subscription")} />
        )}
        {/* Вопрос про обратную связь: изредка, при тех же условиях, что и продажа; одна инициатива OKI за сессию. Точечно - про раздел, где человек только что был. */}
        {!initialTurns && okiReady && hintReady && !oki && !hint && !turns.some((x) => x.pending) && (
          <OkiFeedbackCard point="chat" section={lastVisitedSection()} />
        )}
      </div>
      <div
        data-testid="assistant-composer"
        className="shrink-0 overflow-x-hidden bg-background px-3 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-2 sm:px-4"
      >
        <form
          className="flex min-w-0 items-end gap-0.5 rounded-2xl border border-border bg-card py-0.5 pl-3 pr-0.5 shadow-sm focus-within:border-foreground/30"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={inputRef}
            data-testid="assistant-input"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              resizeComposerInput(e.currentTarget);
            }}
            onKeyDown={onKey}
            rows={1}
            maxLength={MAX_LEN}
            placeholder={A.placeholder}
            aria-label={A.placeholder}
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2.5 text-[16px] leading-snug text-foreground outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted-foreground"
          />
          <OkiAutoplayToggle variant="icon" />
          <VoiceDictationButton value={text} onChange={setText} compact />
          <OkiTalkButton variant="icon" disabled={busy} onTranscript={(msg) => send(msg)} />
          <button
            type="submit"
            aria-label={A.send}
            data-testid="assistant-send"
            disabled={busy || !text.trim()}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </button>
        </form>
      </div>
      <OkiVoiceBar />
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
