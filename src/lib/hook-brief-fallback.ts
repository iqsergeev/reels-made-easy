import { hookForVideo } from "./hook-text";

// Only use the two typed brief labels, never personal profile history, raw analysis, or contacts.
const PRIVATE_OR_CLAIM = /(?:@|https?:|www\.|(?:\d[\s()+.\-]*){7}|\b(?:token|secret|password|bearer)\b|(?:sk|xr)[_-]|api[ _-]?key|парол|секрет|токен|телефон|ключ доступа|паспорт|гарантир|гарантирован|\d\s*%)/iu;

function publicLabel(raw: string, limit: number): string {
  const text = raw.normalize("NFC").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/[<>`*_#«»“”"']/gu, "").replace(/\s+/gu, " ").trim().replace(/[.,!?;:]+$/u, "");
  if (!text || PRIVATE_OR_CLAIM.test(text)) return "";
  if (text.length <= limit) return text;
  const short = text.slice(0, limit).replace(/\s+\S*$/u, "").trim();
  return (short || text.slice(0, limit - 1)) + "…";
}

/** Neutral, editable hooks for provider failures. No claims, client cases, CTA or extra calls. */
export function explicitBriefHookFallback(input: {
  product: string;
  audience: string;
  lang: "ru" | "en";
  count: number;
}): string[] {
  const product = publicLabel(input.product, 48);
  const audience = publicLabel(input.audience, 34);
  if (!product && !audience) return [];
  const english = input.lang === "en";
  const title = english ? `“${product || audience}”` : `«${product || audience}»`;
  const viewer = english ? `“${audience}”` : `«${audience}»`;
  const hooks = english ? [
    product && audience ? `For ${viewer}: what should you check before choosing ${title}?` : `Exploring ${title}? Here is where to start.`,
    `Exploring ${title}: the first decision worth making`,
    `Not sure about ${title}? Start with this question`,
    `Before choosing ${title}, what would you compare?`,
    `What to clarify before you try ${title} for yourself`,
    `Trying ${title} for the first time: what makes sense?`,
    `How could you try ${title} on a small scale?`,
    `Considering ${title}: how do you tell if it suits your goal?`,
    `What is easy to overlook with ${title}?`,
    `When looking into ${title}, what can you check for yourself?`,
  ] : [
    product && audience ? `Для тех, кто узнаёт себя в «${audience}»: что проверить перед выбором ${title}?` : `Присматриваешься к ${title}? Вот с чего начать.`,
    `Тема ${title}: с какого решения лучше начать`,
    `Не знаешь, что выбрать? Начни с главного вопроса про ${title}.`,
    `Перед выбором ${title}: что стоит сравнить?`,
    `Что уточнить перед тем, как пробовать ${title}?`,
    `Первый опыт с ${title}: что имеет смысл для новичка?`,
    `Как попробовать ${title} в небольшом масштабе?`,
    `Как понять, подходит ли ${title} под задачу?`,
    `Что легко упустить, когда выбираешь ${title}?`,
    `Что можно проверить самостоятельно, когда выбираешь ${title}?`,
  ];
  return hooks.slice(0, Math.min(10, Math.max(0, input.count))).map((hook) => hookForVideo(hook));
}
