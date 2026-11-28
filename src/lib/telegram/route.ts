/**
 * Куда идёт сообщение из Telegram - те же правила, что у поля ввода во вкладке «Чат»
 * (OnboardingChat, variant="tab"): ответ на шаг распаковки или вопрос помощнику.
 */
import { isOffTopicStepMessage } from "../cabinet-help";
import type { OnboardingChatAction } from "../onboarding-chat.functions";
import {
  NICHE_SUBTYPE_MAX,
  ONB_ANSWER_MAX,
  ONB_REFINE_MAX,
  guessDirection,
  type OnbState,
  type OnbTextStep,
} from "../onboarding-chat";

const TEXT_STEPS: readonly OnbTextStep[] = [
  "who",
  "what",
  "whom",
  "goal",
  "combined",
  "topics",
  "focus",
];

export type ChatRoute =
  | { kind: "help"; notAnAnswer: boolean; afterResults: boolean; keep: boolean }
  | { kind: "act"; action: OnboardingChatAction }
  | { kind: "none" };

export function resultsInput(state: OnbState): boolean {
  return state.step === "results" && Boolean(state.results) && Boolean(state.direction?.confirmed);
}

/** Ответ на текущий шаг распаковки (submitAnswer во вкладке «Чат»). null - шагу текст не нужен. */
export function answerAction(state: OnbState, v: string): OnboardingChatAction | null {
  const step = state.step;
  if (step === "links") return { type: "links", text: v.slice(0, 1200) };
  if (step === "tone") {
    const tone = /^(на ты|на «ты»|на "ты"|ты|ty|informal)$/i.test(v)
      ? "ty"
      : /^(на вы|на «вы»|на "вы"|вы|vy|formal)$/i.test(v)
        ? "vy"
        : /вы/i.test(v)
          ? "vy"
          : "ty";
    return { type: "tone", tone };
  }
  if (step === "direction" || step === "direction_pick") {
    const yes = /^(да|ок|хорошо|верно|подтверждаю|ага|yes|ok|y)$/i.test(v);
    if (step === "direction" && state.direction?.confirmed && yes) return { type: "confirm" };
    const g = guessDirection(v);
    const knownMatch =
      Boolean(g.subtype) && v.trim().length <= 24 && (g.niche === "realty" || g.niche === "mlm");
    return {
      type: "pick",
      niche: knownMatch ? g.niche : "blog",
      subtype: knownMatch ? g.subtype : v.slice(0, NICHE_SUBTYPE_MAX),
    };
  }
  if (step === "refine" && /^(всё верно|все верно|верно|ок|хорошо|да)$/i.test(v))
    return { type: "refine_ok" };
  if (step === "refine") return { type: "refine", text: v.slice(0, ONB_REFINE_MAX) };
  const textStep = (TEXT_STEPS as readonly string[]).includes(step) ? (step as OnbTextStep) : null;
  if (!textStep) return null;
  return { type: "answer", step: textStep, text: v.slice(0, ONB_ANSWER_MAX) };
}

export function routeChatText(state: OnbState, raw: string): ChatRoute {
  const v = raw.trim();
  if (!v) return { kind: "none" };
  const notAnAnswer = isOffTopicStepMessage(v);
  const afterResults = resultsInput(state);
  if (notAnAnswer || afterResults) return { kind: "help", notAnAnswer, afterResults, keep: true };
  const action = answerAction(state, v);
  return action ? { kind: "act", action } : { kind: "none" };
}
