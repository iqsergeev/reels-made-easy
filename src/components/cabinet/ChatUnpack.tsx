/**
 * «Распаковка» прямо в «Чате» на главном экране (без перехода в раздел).
 * Те же вопросы, те же серверные функции и то же сохранение, что и у раздела «Распаковка» (AuthorUnpack.tsx):
 * OKI задаёт вопросы по одному карточками, человек отвечает в поле чата, ответы сохраняются после каждого.
 * Состояние и действия - в хуке useChatUnpack, карточки - в ChatUnpackFeed.
 */
import { useStickToBottom } from "@/lib/feed-scroll";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { firstExpressQuestion, firstQuickQuestion, type AuthorProfile } from "@/lib/author-unpack";
import {
  answerAuthorUnpack,
  buildAuthorProfile,
  confirmAuthorProfile,
  continueToFullUnpack,
  generateAuthorKit,
  getAuthorUnpack,
  startAuthorUnpack,
  type AuthorUnpackResult,
  type AuthorUnpackState,
} from "@/lib/author-unpack.functions";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { isPlanLimitError } from "@/lib/plan-limit";
import { PlanLimitCard } from "./PlanLimitCard";
import { OkiSpeakButton } from "./OkiVoiceControls";
import { OKI_CHAT_VOICE_UI } from "@/lib/oki-chat-voice-ui";
import { OkiFace } from "./OkiFace";
import { EN, RU, ProfileView, type Dict } from "./AuthorUnpack";
import { BOT_CARD, USER_BUBBLE } from "./chat-bubbles";

type Busy = null | "load" | "answer" | "build" | "confirm" | "start" | "kit";

export type ChatUnpack = ReturnType<typeof useChatUnpack>;

export function useChatUnpack(lang: "ru" | "en") {
  const t: Dict = lang === "en" ? EN : RU;
  const load = useServerFn(getAuthorUnpack);
  const start = useServerFn(startAuthorUnpack);
  const answer = useServerFn(answerAuthorUnpack);
  const build = useServerFn(buildAuthorProfile);
  const confirm = useServerFn(confirmAuthorProfile);
  const fullUnpack = useServerFn(continueToFullUnpack);
  const makeKit = useServerFn(generateAuthorKit);

  const [active, setActive] = useState(false);
  const [state, setState] = useState<AuthorUnpackState | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [chosen, setChosen] = useState<null | "express" | "full">(null);
  const [draft, setDraft] = useState<AuthorProfile | null>(null);
  const buildTried = useRef(false);
  const startTried = useRef(false);
  const kitTried = useRef(false);
  const resumed = useRef(false);

  const apply = useCallback((res: AuthorUnpackResult) => {
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setError("");
    setState(res);
    setDraft(res.profile);
    return true;
  }, []);

  const run = useCallback(
    async (kind: Exclude<Busy, null>, fn: () => Promise<AuthorUnpackResult>) => {
      setBusy(kind);
      try {
        return apply(await fn());
      } catch {
        setError(t.error);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [apply, t.error],
  );

  const open = useCallback(() => {
    setActive(true);
    setError("");
    setState(null);
    buildTried.current = false;
    startTried.current = false;
    kitTried.current = false;
    setChosen(null);
    setBusy("load");
    void load()
      .then((res) => {
        if (res.ok && res.started && res.history.length > 0) resumed.current = true;
        apply(res);
      })
      .catch(() => setError(t.loadError))
      .finally(() => setBusy(null));
  }, [apply, load, t.loadError]);

  const close = useCallback(() => setActive(false), []);

  // Интервью этапа закончено - сразу собираем профиль (один раз за заход).
  useEffect(() => {
    if (active && state?.needsProfile && !buildTried.current && !busy) {
      buildTried.current = true;
      void run("build", () => build());
    }
  }, [active, state?.needsProfile, busy, build, run]);

  // Режим выбран, а вопроса ещё нет - сеем его на сервере.
  useEffect(() => {
    if (!active || !state?.available || state.status !== "interview" || state.current || state.needsProfile) return;
    if (busy || startTried.current) return;
    if (!chosen && state.history.length === 0) return;
    startTried.current = true;
    void run("start", () => start({ data: { lang, ...(chosen ? { mode: chosen } : {}) } }));
  }, [active, state, busy, lang, run, start, chosen]);

  // Экспресс закончен: пишем хуки, текст на подложку и призыв (один раз за заход).
  useEffect(() => {
    if (!active || !state?.available || !state.draft || state.status !== "confirmed") return;
    if (state.kit || busy || kitTried.current) return;
    kitTried.current = true;
    void run("kit", () => makeKit({ data: {} }));
  }, [active, state, busy, makeKit, run]);

  const express = (state?.mode ?? chosen) === "express" || chosen === "express";
  const needChoice = Boolean(
    state?.available && state.status === "interview" && state.history.length === 0 && !state.needsProfile && !chosen,
  );
  const fallbackQuestion =
    state?.available && state.status === "interview" && !state.needsProfile && !needChoice
      ? express
        ? firstExpressQuestion(lang)
        : firstQuickQuestion(lang)
      : "";
  const questionText = state?.current?.text || fallbackQuestion;
  const total = state?.progress.total ?? (express ? (state?.expressLimit ?? 6) : 7);
  const number = Math.min((state?.progress.done ?? 0) + 1, total);
  const canAnswer = Boolean(
    active && state?.available && state.status === "interview" && questionText && !state.needsProfile && !needChoice,
  );

  const pickMode = (mode: "express" | "full") => {
    startTried.current = true;
    setChosen(mode);
    void run("start", () => start({ data: { lang, mode } }));
  };

  /** Ответ на текущий вопрос: тот же серверный вызов, что и в разделе «Распаковка». */
  const submit = (raw: string, skip = false) => {
    const v = raw.trim().slice(0, OKI_INPUT_MAX);
    if (busy || (!skip && !v) || !state) return;
    setPending(skip ? "" : v);
    void (async () => {
      setBusy("answer");
      try {
        if (!state.started || !state.current) {
          const seeded = await start({ data: { lang, ...(chosen ? { mode: chosen } : {}) } });
          apply(seeded);
          if (!seeded.ok || !("current" in seeded) || !seeded.current) {
            setError(t.error);
            return;
          }
        }
        apply(await answer({ data: { answer: skip ? "" : v, skip, lang } }));
      } catch {
        setError(t.error);
      } finally {
        setBusy(null);
        setPending("");
      }
    })();
  };

  const confirmProfile = () => {
    if (!draft || busy) return;
    void run("confirm", () => confirm({ data: { profile: draft } }));
  };
  const goFull = () => {
    buildTried.current = false;
    resumed.current = true;
    void run("start", () => fullUnpack({ data: { lang } }));
  };
  const retryBuild = () => void run("build", () => build());
  const retryKit = () => void run("kit", () => makeKit({ data: {} }));

  return {
    t,
    lang,
    active,
    state,
    busy,
    error,
    pending,
    draft,
    needChoice,
    questionText,
    total,
    number,
    canAnswer,
    resumed: resumed.current,
    express,
    open,
    close,
    pickMode,
    submit,
    confirmProfile,
    goFull,
    retryBuild,
    retryKit,
  };
}

function OkiCard({ children, speech, testId }: { children: React.ReactNode; speech?: string; testId?: string }) {
  return (
    <div className="flex min-w-0 items-end justify-start gap-1" data-testid={testId}>
      <div className={cn(BOT_CARD, "whitespace-pre-wrap")}>{children}</div>
      {OKI_CHAT_VOICE_UI && speech ? <OkiSpeakButton text={speech} /> : null}
    </div>
  );
}

function UserBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 justify-end">
      <div className={USER_BUBBLE}>{children}</div>
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2.5 py-1 pl-1" role="status" aria-live="polite" data-testid="chat-unpack-working">
      <OkiFace state="thinking" size={28} testId="chat-unpack-working-face" />
      <span className="chat-working-text text-[16px] font-medium leading-none">{label}</span>
    </div>
  );
}

/** Быстрые ответы под карточкой OKI: светлая «таблетка» без рамки-кнопки в стиле чата. */
const quick =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-full border border-border bg-transparent px-3.5 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
const quickMain =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-full bg-foreground px-3.5 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";

/** Тексты после базы знаний в чате OKI: без отправки в другие разделы. */
const CHAT_NEXT_RU = {
  text: "Профиль готов. Следующий шаг - прикрепи через «+» короткое видео, где ты в кадре, и я соберу ролик прямо здесь.",
  button: "Собрать ролик здесь",
} as const;
const CHAT_NEXT_EN = {
  text: "Your profile is ready. Next step - attach a short video with you in frame via «+», and I'll build a Reel right here.",
  button: "Build a Reel here",
} as const;

export function ChatUnpackFeed({
  u,
  onFillInput,
  onOpenSection,
  onOpenSubscription,
}: {
  u: ChatUnpack;
  /** Положить текст в поле ввода (быстрые варианты первого вопроса). */
  onFillInput: (text: string) => void;
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  onOpenSubscription?: (() => void) | undefined;
}) {
  const { t, state } = u;
  const endRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useStickToBottom(endRef);
  useEffect(() => {
    // Только лента и только если человек у низа (порог 80 px): не дёргаем экран, когда листают вверх (1.388).
    stickToEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.history.length, state?.current?.text, u.busy, u.needChoice, state?.status, u.pending, u.error]);

  if (!u.active) return null;
  const helloText = u.resumed
    ? t.resume(u.number)
    : u.express
      ? t.helloExpress(u.total)
      : t.hello;
  const planLimit = u.error && isPlanLimitError(u.error);

  return (
    <div className="space-y-4" data-testid="chat-unpack">
      <UserBubble>{u.lang === "en" ? "Update the knowledge base about you" : "Обновить базу знаний о тебе"}</UserBubble>
      {u.busy === "load" && <Working label={t.thinking} />}

      {state && !state.available && <OkiCard>{t.soon}</OkiCard>}

      {u.needChoice && (
        <div className="space-y-2" data-testid="chat-unpack-mode">
          <OkiCard speech={t.modeOki} testId="oki-mode-hello">
            {t.modeOki}
          </OkiCard>
          <div className="flex min-w-0 flex-col gap-2 pl-1 sm:flex-row">
            <button type="button" className={quickMain} disabled={u.busy !== null} onClick={() => u.pickMode("express")} data-testid="chat-unpack-express">
              {t.modeExpress}
            </button>
            <button type="button" className={quick} disabled={u.busy !== null} onClick={() => u.pickMode("full")} data-testid="chat-unpack-full">
              {t.modeFull}
            </button>
          </div>
        </div>
      )}

      {state?.available && !u.needChoice && (
        <>
          <OkiCard speech={helloText} testId="oki-hello">
            {helloText}
          </OkiCard>
          {state.history.map((h, i) => (
            <div key={i} className="space-y-4">
              <OkiCard speech={h.question}>{h.question}</OkiCard>
              <UserBubble>{h.answer}</UserBubble>
            </div>
          ))}
          {u.pending && u.questionText && (
            <div className="space-y-4">
              <OkiCard>{u.questionText}</OkiCard>
              <UserBubble>{u.pending}</UserBubble>
            </div>
          )}
          {u.busy === "answer" && <Working label={t.thinking} />}
          {u.canAnswer && !u.pending && u.busy !== "answer" && (
            <div className="space-y-2" data-testid="chat-unpack-question">
              <p className="pl-1 text-[15px] font-medium text-muted-foreground" data-testid="chat-unpack-progress">
                {t.questionN(u.number, u.total)}
              </p>
              <OkiCard
                testId="oki-question"
                speech={`${state.current?.ack ? `${state.current.ack}\n\n` : ""}${u.questionText}`}
              >
                {state.current?.ack ? `${state.current.ack}\n\n` : ""}
                {u.questionText}
              </OkiCard>
              <div className="flex min-w-0 flex-wrap gap-2 pl-1">
                {u.number === 1 && !state.current?.followup && state.history.length === 0 &&
                  t.q1Chips.map((chip) => (
                    <button key={chip} type="button" className={quick} onClick={() => onFillInput(chip)} data-testid="chat-unpack-chip">
                      {chip}
                    </button>
                  ))}
                <button type="button" className={quick} disabled={u.busy !== null} onClick={() => u.submit("", true)} data-testid="chat-unpack-skip">
                  {t.skip}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {u.busy === "build" && <Working label={t.building} />}
      {state?.needsProfile && u.busy !== "build" && !u.error && (
        <div className="flex pl-1">
          <button type="button" className={quickMain} onClick={u.retryBuild} data-testid="chat-unpack-build">
            {t.buildRetry}
          </button>
        </div>
      )}

      {/* Ошибка - там, где она случилась по ходу разговора: после вопросов и ответов, а не над приветствием OKI (1.388). */}
      {u.error && planLimit && <PlanLimitCard reason="plan" {...(onOpenSubscription ? { onOpenPlan: onOpenSubscription } : {})} />}
      {u.error && !planLimit && (
        <div className="space-y-2" data-testid="chat-unpack-error">
          <OkiCard>{u.error}</OkiCard>
          <div className="flex flex-wrap gap-2 pl-1">
            <button type="button" className={quick} onClick={u.open} data-testid="chat-unpack-retry">
              {t.retry}
            </button>
          </div>
        </div>
      )}

      {/* Итог: профиль собран только из ответов; подтверждение сохраняет его так же, как в разделе «База знаний о тебе». */}
      {state?.available && u.draft && state.status !== "interview" && (
        <div className="space-y-2" data-testid="chat-unpack-profile">
          <div className={cn(BOT_CARD, "space-y-3")}>
            <p className="text-[17px] font-semibold">{t.profileTitle}</p>
            <p className="text-[14px] text-muted-foreground">{t.profileLead}</p>
            <ProfileView t={t} p={u.draft} />
          </div>
          {state.status === "review" && (
            <div className="flex min-w-0 flex-wrap gap-2 pl-1">
              <button type="button" className={quickMain} disabled={u.busy !== null} onClick={u.confirmProfile} data-testid="chat-unpack-confirm">
                {u.busy === "confirm" ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
                {t.confirm}
              </button>
              <button type="button" className={quick} onClick={() => onOpenSection?.("unpack")} data-testid="chat-unpack-edit">
                {t.edit}
              </button>
            </div>
          )}
        </div>
      )}

      {state?.available && state.status === "confirmed" && (
        <div className="space-y-2" data-testid="chat-unpack-done">
          <OkiCard speech={state.draft ? t.draftConfirmed : t.confirmed}>{state.draft ? t.draftConfirmed : t.confirmed}</OkiCard>
          {u.busy === "kit" && <Working label={t.kitBuilding} />}
          {state.kit && <OkiCard>{t.kitLead}</OkiCard>}
          {state.draft && !state.kit && u.busy !== "kit" && (
            <div className="flex pl-1">
              <button type="button" className={quick} onClick={u.retryKit} data-testid="chat-unpack-kit-retry">
                {t.kitRetry}
              </button>
            </div>
          )}
          {state.draft && state.canFull && (
            <div className="flex pl-1">
              <button type="button" className={quick} disabled={u.busy !== null} onClick={u.goFull} data-testid="chat-unpack-more">
                {t.draftFull}
              </button>
            </div>
          )}
          {state.draft && !state.canFull && (
            <PlanLimitCard reason="plan" {...(onOpenSubscription ? { onOpenPlan: onOpenSubscription } : {})} />
          )}
          {/* Из чата OKI никуда не уводим: следующий шаг - прикрепить видео через «+» прямо здесь. */}
          <OkiCard>
            {u.lang === "en" ? CHAT_NEXT_EN.text : CHAT_NEXT_RU.text}
          </OkiCard>
          <div className="flex pl-1">
            <button
              type="button"
              className={quickMain}
              onClick={() =>
                onFillInput(
                  u.lang === "en" ? "Let's make a Reel right here" : "Давай соберём ролик прямо здесь",
                )
              }
              data-testid="chat-unpack-studio"
            >
              {u.lang === "en" ? CHAT_NEXT_EN.button : CHAT_NEXT_RU.button}
            </button>
          </div>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
