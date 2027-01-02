/**
 * Цены выбора нейросети в «Чате» (1.685): закупка через агрегатор, долл. за 1 млн токенов.
 * Кредиты = ceil(себестоимость в рублях × 2), минимум 1; 1 кредит = 1 рубль.
 */
import { RUB_PER_CREDIT, usdRubRate } from "./ai-pricing";

export const CHAT_MODEL_MARKUP = 2;

export type ChatModelId = "consilium" | "grok-4.7" | "gpt-6.3-astra" | "claude-opus-5-6" | "gemini-3.1-pro" | "own";

export const CHAT_MODEL_IDS: readonly ChatModelId[] = ["consilium", "grok-4.7", "gpt-6.3-astra", "claude-opus-5-6", "gemini-3.1-pro", "own"];

export function normalizeChatModel(raw: string | null | undefined): ChatModelId {
  const v = (raw ?? "").trim().toLowerCase();
  if ((CHAT_MODEL_IDS as readonly string[]).includes(v)) return v as ChatModelId;
  if (v === "grok-4-7") return "grok-4.7";
  if (v === "gpt-6-3-astra") return "gpt-6.3-astra";
  return "consilium";
}

type Price = { inputPerM: number; outputPerM: number };

/** Закупочные цены флагманов. */
export const FLAGSHIP_PURCHASE_USD: Readonly<Record<string, Price>> = {
  "grok-4.7": { inputPerM: 0.8, outputPerM: 2.4 },
  "grok-4-7": { inputPerM: 0.8, outputPerM: 2.4 },
  "gpt-6.3-astra": { inputPerM: 2.4, outputPerM: 12 },
  "gpt-6-3-astra": { inputPerM: 2.4, outputPerM: 12 },
  "gpt-6-astra": { inputPerM: 2.4, outputPerM: 12 },
  "claude-opus-5-6": { inputPerM: 1.6, outputPerM: 8 },
  "gemini-3.1-pro": { inputPerM: 0.5, outputPerM: 3.5 },
};

/** Модель черновика OKI, если её нет в таблице: считаем по цене GPT-6.3 Astra (с запасом). */
const DRAFT_FALLBACK: Price = { inputPerM: 2.4, outputPerM: 12 };

export type UsageLike = { model: string; promptTokens: number; completionTokens: number; ok: boolean };

export function purchaseCostUsd(calls: readonly UsageLike[]): number {
  let usd = 0;
  for (const c of calls) {
    if (!c.ok) continue;
    const p = FLAGSHIP_PURCHASE_USD[c.model.trim().toLowerCase()] ?? DRAFT_FALLBACK;
    usd += (Math.max(0, c.promptTokens) * p.inputPerM + Math.max(0, c.completionTokens) * p.outputPerM) / 1_000_000;
  }
  return usd;
}

export function creditsForPurchase(calls: readonly UsageLike[], rate = usdRubRate()): number {
  const rub = purchaseCostUsd(calls) * rate * CHAT_MODEL_MARKUP;
  return Math.max(1, Math.ceil(rub / RUB_PER_CREDIT - 1e-9));
}

/** Доплата до полной цены ответа выбранного режима: уже списанный обычный ответ входит в эту цену. */
export function consiliumExtraCredits(target: number, alreadyCharged: number): number {
  return Math.max(0, target - Math.max(0, alreadyCharged));
}
