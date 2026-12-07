/**
 * Вопрос от OKI про обратную связь (1.238): сообщение в ленте, а не баннер.
 * Короткий вопрос с быстрыми кнопками, поле «своими словами» с голосом, «Не сейчас» и «Больше не спрашивай».
 * Когда спрашивать - решает сервер (после первого результата, не чаще раза в несколько дней), а здесь ещё
 * правило «одна инициатива OKI за сессию»: если уже было предложение про платное или приветствие, молчим.
 * Правила и тексты - lib/oki-feedback.ts.
 */
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { OKI_AVATAR } from "@/lib/author-unpack";
import {
  addOkiFeedbackDetails,
  getOkiFeedbackEligibility,
  markOkiFeedbackShown,
  pauseOkiFeedback,
  submitOkiFeedback,
} from "@/lib/oki-feedback.functions";
import {
  detailsPromptFor,
  feedbackQuestion,
  feedbackUi,
  type FeedbackChip,
  type FeedbackPoint,
  type FeedbackSection,
} from "@/lib/oki-feedback";
import { claimInitiative } from "@/lib/oki-initiative";
import { VoiceDictationButton, cancelVoiceDictation } from "./VoiceDictationButton";

type Phase = "off" | "ask" | "write" | "details" | "thanks" | "snoozed" | "never";

/** Продажа (OkiSalesCard) решает за пару секунд; вопрос про обратную связь чуть ждёт, чтобы не отнять у неё место. */
export const FEEDBACK_YIELD_MS = 2500;

const bubble =
  "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed text-foreground";
const primaryBtn =
  "min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const chipBtn =
  "min-h-11 max-w-full cursor-pointer whitespace-normal break-words rounded-full border border-border bg-background px-4 py-2 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-muted";
const quietBtn =
  "min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground";

export function OkiFeedbackCard({
  point,
  section,
  className,
  initialEligible,
  yieldMs = FEEDBACK_YIELD_MS,
}: {
  point: FeedbackPoint;
  /** Раздел, где человек только что был (для точечного вопроса в «Чате»). */
  section?: FeedbackSection | null;
  className?: string;
  /** Тесты: решение сервера без запроса. */
  initialEligible?: { show: boolean; userId: string };
  yieldMs?: number;
}) {
  const { lang } = useLang();
  const l = lang === "en" ? "en" : "ru";
  const ui = feedbackUi(l);
  const check = useServerFn(getOkiFeedbackEligibility);
  const [phase, setPhase] = useState<Phase>("off");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const savedId = useRef<string | null>(null);
  const decided = useRef(false);
  const q = feedbackQuestion(point, l, section ?? null);

  useEffect(() => {
    if (decided.current) return;
    decided.current = true;
    let alive = true;
    let timer: number | undefined;
    const decide = (r: { show: boolean; userId: string }) => {
      if (!alive || !r.show) return;
      timer = window.setTimeout(() => {
        if (!alive) return;
        if (!claimInitiative(r.userId, "feedback")) return;
        setPhase("ask");
        void Promise.resolve()
          .then(() => markOkiFeedbackShown())
          .catch(() => {});
      }, yieldMs);
    };
    if (initialEligible) decide(initialEligible);
    else
      void Promise.resolve()
        .then(() => check())
        .then((r) => {
          if (r) decide(r);
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "off") return null;

  const body = { point, section: q.section, context: q.context };

  const sendChip = (chip: FeedbackChip) => {
    if (busy) return;
    setBusy(true);
    setRating(chip.rating);
    setPhase("details");
    void Promise.resolve()
      .then(() => submitOkiFeedback({ data: { ...body, rating: chip.rating, choice: chip.label } }))
      .then((r) => {
        if (r?.ok && r.id) savedId.current = r.id;
      })
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  const sendText = () => {
    const v = text.trim();
    if (!v || busy) return;
    cancelVoiceDictation();
    setBusy(true);
    void Promise.resolve()
      .then(async () => {
        if (savedId.current)
          await addOkiFeedbackDetails({ data: { id: savedId.current, text: v } });
        else await submitOkiFeedback({ data: { ...body, text: v, rating } });
      })
      .catch(() => {})
      .finally(() => {
        setBusy(false);
        setPhase("thanks");
      });
  };

  const pause = (forever: boolean) => {
    setPhase(forever ? "never" : "snoozed");
    void Promise.resolve()
      .then(() => pauseOkiFeedback({ data: { forever } }))
      .catch(() => {});
  };

  const message =
    phase === "ask" || phase === "write"
      ? q.text
      : phase === "details"
        ? detailsPromptFor(rating ?? 3, l)
        : phase === "thanks"
          ? q.thanks
          : phase === "snoozed"
            ? ui.snoozed
            : ui.never_ok;

  const showField = phase === "write" || phase === "details";

  return (
    <div
      className={cn("min-w-0 space-y-2", className)}
      data-testid="oki-feedback"
      data-phase={phase}
      data-point={point}
    >
      <div className="flex min-w-0 items-end gap-2">
        <img
          src={OKI_AVATAR}
          alt="OKI"
          width={32}
          height={32}
          className="size-8 shrink-0 rounded-full border border-border object-cover"
        />
        <div
          className={cn(
            bubble,
            (phase === "snoozed" || phase === "never") && "text-muted-foreground",
          )}
          data-testid="oki-feedback-text"
        >
          {message}
        </div>
      </div>
      {phase === "ask" && (
        <div className="flex min-w-0 flex-wrap gap-2 pl-10" role="group" aria-label={ui.ariaGroup}>
          {q.chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              data-testid="oki-feedback-chip"
              onClick={() => sendChip(chip)}
              className={chipBtn}
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            data-testid="oki-feedback-own"
            onClick={() => setPhase("write")}
            className={primaryBtn}
          >
            {ui.own}
          </button>
        </div>
      )}
      {showField && (
        <div className="min-w-0 pl-10">
          <form
            className="flex min-w-0 items-end gap-1 rounded-3xl border border-border bg-card p-1.5 pl-4 shadow-sm focus-within:border-foreground/30"
            onSubmit={(e) => {
              e.preventDefault();
              sendText();
            }}
          >
            <textarea
              data-testid="oki-feedback-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder={q.placeholder}
              aria-label={q.placeholder}
              className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-snug text-foreground outline-none placeholder:text-muted-foreground"
            />
            <VoiceDictationButton value={text} onChange={setText} />
          </form>
          <div className="mt-2 flex min-w-0 flex-wrap gap-2">
            <button
              type="button"
              data-testid="oki-feedback-send"
              onClick={sendText}
              disabled={busy || !text.trim()}
              className={primaryBtn}
            >
              {ui.send}
            </button>
            {phase === "details" && (
              <button
                type="button"
                data-testid="oki-feedback-done"
                onClick={() => setPhase("thanks")}
                className={quietBtn}
              >
                {ui.done}
              </button>
            )}
          </div>
        </div>
      )}
      {(phase === "ask" || phase === "write") && (
        <div className="flex min-w-0 flex-wrap gap-2 pl-10">
          <button
            type="button"
            data-testid="oki-feedback-later"
            onClick={() => pause(false)}
            className={quietBtn}
          >
            {ui.later}
          </button>
          <button
            type="button"
            data-testid="oki-feedback-never"
            onClick={() => pause(true)}
            className={quietBtn}
          >
            {ui.never}
          </button>
        </div>
      )}
    </div>
  );
}
