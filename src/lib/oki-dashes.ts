import type { HelpAnswer } from "./cabinet-help";

/** В ответах OKI клиенту - только короткий дефис. */
export function normalizeOkiDashes(text: string): string;
export function normalizeOkiDashes(text: string | undefined): string | undefined;
export function normalizeOkiDashes(text: string | undefined): string | undefined {
  if (typeof text !== "string") return text;
  return text.replace(/[‒–—―]/g, "-");
}

export const OKI_DASH_RULE_RU =
  "В любом тексте для клиента используй только короткий дефис «-» (между словами - « - »). Длинные и средние тире запрещены, в том числе в хуках, сценариях, цитатах и списках.";
export const OKI_DASH_RULE_EN =
  'In all client-facing text, including hooks, scripts, quotes and lists, use only the short hyphen «-» (between words " - "). Never use em dashes or en dashes.';

export function normalizeOkiAnswerDashes<A extends HelpAnswer>(answer: A): A {
  const n = (s: string): string => normalizeOkiDashes(s);
  const out: HelpAnswer = (() => {
    switch (answer.kind) {
      case "text":
        return {
          ...answer,
          text: n(answer.text),
          ...(answer.observations ? { observations: answer.observations.map(n) } : {}),
        };
      case "cards":
        return {
          ...answer,
          summary: n(answer.summary),
          items: answer.items.map((item) => ({ ...item, hook: n(item.hook) })),
        };
      case "hooks":
        return {
          ...answer,
          text: n(answer.text),
          items: answer.items.map((item) => ({
            ...item,
            angle: n(item.angle),
            label: n(item.label),
            text: n(item.text),
          })),
        };
      case "ask_act":
        return { ...answer, text: n(answer.text) };
    }
  })();
  return out as A;
}
