/**
 * Агентный режим OKI в «Чате» («Оки, настрой всё»): хук useOkiAgent и лента OkiAgentFeed.
 * Сессия живёт на сервере (oki-agent.functions.ts): перезагрузка, пауза и продолжение её не теряют.
 * Ответы OKI, пришедшие на этом показе, печатаются машинкой (20 мс на символ), сохранённые - сразу целиком.
 * Действия с ценой - только карточкой «Да, запускай» / «Изменить». Ссылки ведут в разделы, сами ничего не включают.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getOkiAgent,
  okiAgentAct,
  type OkiAgentInput,
  type OkiAgentResult,
} from "@/lib/oki-agent.functions";
import {
  AGENT_STEPS,
  confirmQuestion,
  priceLine,
  stepCaption,
  stepNumber,
  type AgentLinkSection,
  type AgentMessage,
  type AgentSession,
} from "@/lib/oki-agent";
import type { HelpBilling } from "@/lib/cabinet-help";
import type { OkiBlock } from "@/lib/oki-gate";
import { okiBillingLine } from "@/lib/credits";
import { BOT_CARD, USER_BUBBLE } from "./chat-bubbles";
import { OkiTypewriter } from "./OkiTypewriter";
import { OkiFace } from "./OkiFace";

export const AGENT_TEXT = {
  title: "Настройка с OKI",
  pause: "Пауза",
  resume: "Продолжить",
  reset: "Сбросить",
  resetAsk: "Сбросить настройку? Всё, что уже запущено, останется.",
  resetYes: "Да, сбросить",
  cancel: "Отмена",
  paused: "Настройка на паузе",
  confirm: "Да, запускай",
  change: "Изменить",
  notEnough: "Не хватает кредитов",
  working: "OKI думает",
  notReady: "Режим «Настрой всё» скоро заработает. А пока спроси меня о чём угодно - помогу.",
  error: "Не получилось связаться с сервером. Попробуй ещё раз.",
} as const;

type Blocked = { kind: OkiBlock; account?: HelpBilling | undefined };

/** Классы кнопок: текст 13 px, высота 40 px, без цветной заливки кроме основной кнопки. */
export const agentBtn =
  "inline-flex h-10 max-w-full min-w-0 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";
export const agentBtnMain = cn(agentBtn, "bg-foreground text-background hover:opacity-90");
export const agentBtnGhost = cn(
  agentBtn,
  "border border-[var(--chat-capsule-border)] text-foreground hover:bg-[var(--chat-btn)]",
);
const agentChip = cn(
  agentBtn,
  "border border-[var(--chat-capsule-border)] px-3 text-muted-foreground hover:bg-[var(--chat-btn)] hover:text-foreground",
);

export type OkiAgent = ReturnType<typeof useOkiAgent>;

export function useOkiAgent(
  opts: {
    initial?: AgentSession | null;
    act?: (input: OkiAgentInput) => Promise<OkiAgentResult>;
  } = {},
) {
  const loadFn = useServerFn(getOkiAgent);
  const actFn = useServerFn(okiAgentAct);
  const [session, setSession] = useState<AgentSession | null>(opts.initial ?? null);
  const [busy, setBusy] = useState(false);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [billing, setBilling] = useState<HelpBilling | null>(null);
  /** Сообщения, которые уже были на экране до этого показа: их не печатаем машинкой. */
  const seen = useRef<Set<string>>(new Set((opts.initial?.messages ?? []).map((m) => m.id)));
  const [loaded, setLoaded] = useState(Boolean(opts.initial !== undefined));

  useEffect(() => {
    if (opts.initial !== undefined) return;
    let alive = true;
    void loadFn()
      .then((res) => {
        if (!alive || !res.ok) return;
        for (const m of res.session?.messages ?? []) seen.current.add(m.id);
        setSession(res.session);
      })
      .catch(() => undefined)
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const call = useCallback(
    async (input: OkiAgentInput, shownText?: string) => {
      setBusy(true);
      setBlocked(null);
      setNotice(null);
      if (shownText) setPendingText(shownText);
      try {
        const res = await (opts.act ?? ((d: OkiAgentInput) => actFn({ data: d })))(input);
        if (res.ok) {
          setSession(res.session);
          setBilling(res.billing ?? null);
        } else if (res.error === "blocked" && res.blocked) {
          setBlocked({ kind: res.blocked, account: res.account });
        } else {
          setNotice(res.error === "not_ready" ? AGENT_TEXT.notReady : AGENT_TEXT.error);
        }
      } catch {
        setNotice(AGENT_TEXT.error);
      } finally {
        setPendingText(null);
        setBusy(false);
      }
    },
    [actFn, opts.act],
  );

  const status = session?.status ?? null;
  /** Лента агента на экране: идёт или закончилась на этом показе, или есть ответ-заглушка. */
  const visible = Boolean(
    (session && (status === "active" || session.messages.some((m) => !seen.current.has(m.id)))) ||
    busy ||
    blocked ||
    notice,
  );
  const canAnswer = status === "active" && !busy;

  const submit = useCallback(
    (text: string) => {
      if (busy) return;
      if (!session || session.status !== "active") void call({ op: "start", text }, text);
      else void call({ op: "message", text }, text);
    },
    [busy, call, session],
  );

  return {
    loaded,
    session,
    busy,
    pendingText,
    blocked,
    notice,
    billing,
    visible,
    paused: status === "paused",
    canAnswer,
    seen,
    submit,
    confirm: (id: string, token: string) => void call({ op: "confirm", id, token }),
    change: (id: string) => void call({ op: "change", id }),
    pause: () => void call({ op: "pause" }),
    resume: () => void call({ op: "resume" }),
    reset: () => void call({ op: "reset" }).then(() => setSession(null)),
    dismiss: () => {
      setBlocked(null);
      setNotice(null);
    },
  };
}

function Steps({ s }: { s: AgentSession }) {
  const n = stepNumber(s.step);
  const done = s.status === "done" || s.step === "done";
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="oki-agent-steps">
      <div className="flex shrink-0 gap-1" aria-hidden="true">
        {AGENT_STEPS.map((st, i) => (
          <span
            key={st}
            className={cn(
              "h-1.5 w-5 rounded-full",
              done || i + 1 < n
                ? "bg-foreground"
                : i + 1 === n
                  ? "bg-foreground/60"
                  : "bg-foreground/15",
            )}
          />
        ))}
      </div>
      <span className="min-w-0 truncate text-[13px] text-muted-foreground">{stepCaption(s)}</span>
    </div>
  );
}

function OkiText({ m, typed, onTyped }: { m: AgentMessage; typed: boolean; onTyped: () => void }) {
  return typed ? (
    <OkiTypewriter onDone={onTyped}>
      <span className="whitespace-pre-wrap">{m.text}</span>
    </OkiTypewriter>
  ) : (
    <span className="whitespace-pre-wrap">{m.text}</span>
  );
}

export function OkiAgentFeed({
  agent,
  onOpenSection,
  renderBlock,
  compact = false,
}: {
  agent: OkiAgent;
  /** На паузе и в чате уже есть обычные сообщения - только строка «Продолжить». */
  compact?: boolean;
  onOpenSection: (section: AgentLinkSection) => void;
  /** Заглушка подписки или «Кредиты закончились» - та же карточка, что в обычном чате. */
  renderBlock: (b: Blocked) => ReactNode;
}) {
  const [askReset, setAskReset] = useState(false);
  const [, force] = useState(0);
  const s = agent.session;

  const paused = Boolean(agent.paused && s && !agent.busy);
  const pausedBar =
    paused && s ? (
      <div
        className="min-w-0 space-y-2 rounded-[20px] border border-[var(--chat-capsule-border)] px-4 py-3"
        data-testid="oki-agent-paused"
      >
        <div className="text-[13px] text-muted-foreground">
          {AGENT_TEXT.paused} · {stepCaption(s)}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            className={agentBtnMain}
            data-testid="oki-agent-resume"
            onClick={agent.resume}
          >
            {AGENT_TEXT.resume}
          </button>
          <button
            type="button"
            className={agentBtnGhost}
            data-testid="oki-agent-reset"
            onClick={agent.reset}
          >
            {AGENT_TEXT.reset}
          </button>
        </div>
      </div>
    ) : null;
  // Пауза, а человек уже пишет в обычный чат - от настройки остаётся только строка «Продолжить».
  if (paused && compact) return pausedBar;
  if (!agent.visible && !paused) return null;

  const messages = s?.messages ?? [];
  const lastOki = [...messages].reverse().find((m) => m.role === "oki");
  const pendingId = s?.pending?.id ?? null;

  return (
    <section className="min-w-0 space-y-3" data-testid="oki-agent" aria-label={AGENT_TEXT.title}>
      {s && s.status === "active" && (
        <div className="min-w-0 space-y-1.5" data-testid="oki-agent-head">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 text-[13px] font-medium text-foreground">
              {AGENT_TEXT.title}
            </div>
            {askReset ? (
              <div
                className="flex min-w-0 flex-wrap items-center gap-2"
                data-testid="oki-agent-reset-ask"
              >
                <span className="text-[13px] text-muted-foreground">{AGENT_TEXT.resetAsk}</span>
                <button
                  type="button"
                  className={agentBtnMain}
                  data-testid="oki-agent-reset-yes"
                  onClick={() => {
                    setAskReset(false);
                    agent.reset();
                  }}
                >
                  {AGENT_TEXT.resetYes}
                </button>
                <button type="button" className={agentBtnGhost} onClick={() => setAskReset(false)}>
                  {AGENT_TEXT.cancel}
                </button>
              </div>
            ) : (
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  className={agentBtnGhost}
                  data-testid="oki-agent-pause"
                  disabled={agent.busy}
                  onClick={agent.pause}
                >
                  {AGENT_TEXT.pause}
                </button>
                <button
                  type="button"
                  className={agentBtnGhost}
                  data-testid="oki-agent-reset"
                  disabled={agent.busy}
                  onClick={() => setAskReset(true)}
                >
                  {AGENT_TEXT.reset}
                </button>
              </div>
            )}
          </div>
          <Steps s={s} />
        </div>
      )}
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="flex justify-end">
            <div className={USER_BUBBLE}>{m.text}</div>
          </div>
        ) : (
          <div key={m.id} className="space-y-2" data-testid="oki-agent-msg">
            <div className="flex min-w-0 justify-start">
              <div className={BOT_CARD}>
                <OkiText
                  m={m}
                  typed={!agent.seen.current.has(m.id)}
                  onTyped={() => {
                    agent.seen.current.add(m.id);
                    force((x) => x + 1);
                  }}
                />
                {m.pending && (
                  <div
                    className="mt-3 space-y-1.5 rounded-2xl border border-[var(--chat-capsule-border)] px-4 py-3"
                    data-testid="oki-agent-card"
                    data-kind={m.pending.kind}
                  >
                    <div className="text-[13px] font-semibold" data-testid="oki-agent-question">
                      {confirmQuestion(m.pending.kind, m.pending.params ?? {}, m.pending.price)}
                    </div>
                    <div className="text-[13px] font-medium">{m.pending.title}</div>
                    {m.pending.details.map((d) => (
                      <div key={d} className="text-[13px] leading-snug text-muted-foreground">
                        {d}
                      </div>
                    ))}
                    <div className="text-[13px] font-medium" data-testid="oki-agent-price">
                      {priceLine(m.pending)
                        .split(" · ")
                        .map((part, k) => (
                          <span key={k}>
                            {k ? " · " : ""}
                            <span className="whitespace-nowrap">{part}</span>
                          </span>
                        ))}
                    </div>
                    {!m.pending.enough && !m.result && (
                      <div
                        className="text-[13px] text-muted-foreground"
                        data-testid="oki-agent-not-enough"
                      >
                        {AGENT_TEXT.notEnough}
                      </div>
                    )}
                    {m.result ? (
                      <div
                        className="flex items-start gap-1.5 pt-1 text-[13px]"
                        data-testid="oki-agent-result"
                        data-ok={m.result.ok ? "1" : "0"}
                      >
                        {m.result.ok ? (
                          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <X className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        )}
                        <span className="min-w-0 break-words">{m.result.text}</span>
                      </div>
                    ) : m.pending.id === pendingId && !paused ? (
                      <div className="flex min-w-0 flex-wrap gap-2 pt-1">
                        {m.pending.enough ? (
                          <button
                            type="button"
                            className={agentBtnMain}
                            data-testid="oki-agent-confirm"
                            disabled={agent.busy}
                            onClick={() => agent.confirm(m.pending!.id, m.pending!.token)}
                          >
                            {AGENT_TEXT.confirm}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={agentBtnMain}
                            data-testid="oki-agent-subscription"
                            onClick={() => onOpenSection("subscription")}
                          >
                            Открыть «Подписку»
                          </button>
                        )}
                        <button
                          type="button"
                          className={agentBtnGhost}
                          data-testid="oki-agent-change"
                          disabled={agent.busy}
                          onClick={() => agent.change(m.pending!.id)}
                        >
                          {AGENT_TEXT.change}
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
            {m.link && (
              <div className="flex pl-1">
                <button
                  type="button"
                  className={agentBtnGhost}
                  data-testid="oki-agent-link"
                  data-section={m.link.section}
                  onClick={() => onOpenSection(m.link!.section)}
                >
                  {m.link.label}
                </button>
              </div>
            )}
            {m.options?.length &&
            m.id === lastOki?.id &&
            !agent.busy &&
            s?.status === "active" &&
            agent.seen.current.has(m.id) ? (
              <div
                className="flex min-w-0 flex-wrap gap-2 pl-1"
                role="group"
                data-testid="oki-agent-options"
              >
                {m.options.map((o) => (
                  <button
                    key={o}
                    type="button"
                    className={agentChip}
                    onClick={() => agent.submit(o)}
                  >
                    <span className="min-w-0 truncate">{o}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {m.id === lastOki?.id && agent.billing && !agent.busy ? (
              <div
                className="pl-1 text-[12px] text-muted-foreground"
                data-testid="oki-agent-billing"
              >
                {okiBillingLine(agent.billing)
                  .split(" · ")
                  .map((part, k) => (
                    <span key={k}>
                      {k ? " · " : ""}
                      <span className="whitespace-nowrap">{part}</span>
                    </span>
                  ))}
              </div>
            ) : null}
          </div>
        ),
      )}
      {agent.pendingText && (
        <div className="flex justify-end">
          <div className={USER_BUBBLE}>{agent.pendingText}</div>
        </div>
      )}
      {agent.busy && (
        <div
          className="flex items-center gap-2.5 py-1 pl-1"
          role="status"
          aria-live="polite"
          data-testid="oki-agent-working"
        >
          <OkiFace state="thinking" size={28} />
          <span className="chat-working-text text-[13px] font-medium leading-none">
            {AGENT_TEXT.working}
          </span>
        </div>
      )}
      {pausedBar}
      {agent.blocked && renderBlock(agent.blocked)}
      {agent.notice && (
        <div className="flex justify-start">
          <div className={BOT_CARD} data-testid="oki-agent-notice">
            {agent.notice}
          </div>
        </div>
      )}
    </section>
  );
}
