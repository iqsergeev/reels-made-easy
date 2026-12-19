/**
 * Цены моделей и пересчёт расхода токенов в кредиты (1.482).
 * Одно место для всех чисел: цены провайдера, курс доллара, наценка, цена кредита.
 *
 * Цены - из официальной документации провайдера:
 *   https://docs.x.ai/docs/models/grok-4.20-0309-non-reasoning (вход $1.25, кэш $0.20, выход $2.50 за 1M токенов)
 *   https://docs.x.ai/docs/models (grok-4.7: вход $2.00, выход $6.00 за 1M токенов)
 *   Проверено 15.12.2026. Цены даны для обычного контекста (до 200K токенов) - наши запросы гораздо короче.
 * Кэшированный вход считаем по полной цене входа: списание выходит чуть с запасом, но не меньше реального.
 */

export type ModelPrice = {
  /** USD за 1M входных токенов. */
  inputPerM: number;
  /** USD за 1M выходных токенов. */
  outputPerM: number;
};

export const AI_PRICES_CHECKED_AT = "2026-12-15";

export const AI_MODEL_PRICES_USD: Readonly<Record<string, ModelPrice>> = {
  "grok-4.20-0309-non-reasoning": { inputPerM: 1.25, outputPerM: 2.5 },
  "grok-4.7": { inputPerM: 2, outputPerM: 6 },
  "gpt-5.4-mini": { inputPerM: 0.75, outputPerM: 4.5 },
  "gpt-6-astra": { inputPerM: 10, outputPerM: 50 },
};

/** Другие имена тех же моделей (из той же страницы документации). */
const MODEL_ALIASES: Readonly<Record<string, string>> = {
  "grok-4.20-non-reasoning": "grok-4.20-0309-non-reasoning",
  "grok-4.20-non-reasoning-latest": "grok-4.20-0309-non-reasoning",
  "grok-4.20-beta-0309-non-reasoning": "grok-4.20-0309-non-reasoning",
};

/**
 * Модель без известной цены (другой провайдер или новая модель): считаем по самой дорогой из известных,
 * чтобы не списать меньше реального. Когда модель добавят в таблицу выше - посчитается точно.
 */
export const FALLBACK_MODEL = "grok-4.7";

/** Наценка на себестоимость генерации. */
export const AI_CREDIT_MARKUP = 2;

/** Сколько рублей в одном кредите. */
export const RUB_PER_CREDIT = 1;

/** Курс USD/RUB по умолчанию, если на сервере не задан AI_USD_RUB_RATE. */
export const DEFAULT_USD_RUB_RATE = 100;

/** Курс из переменной окружения AI_USD_RUB_RATE (число больше 0), иначе значение по умолчанию. */
export function usdRubRate(env: Record<string, string | undefined> | undefined = typeof process !== "undefined" ? process.env : undefined): number {
  const raw = env?.["AI_USD_RUB_RATE"]?.trim().replace(",", ".");
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100_000 ? n : DEFAULT_USD_RUB_RATE;
}

export function priceForModel(model: string): { price: ModelPrice; known: boolean; model: string } {
  const id = (model || "").trim().toLowerCase().replace(/^(?:xai|openai)\//, "");
  const canonical = MODEL_ALIASES[id] ?? id;
  const hit = AI_MODEL_PRICES_USD[canonical];
  if (hit) return { price: hit, known: true, model: canonical };
  return { price: AI_MODEL_PRICES_USD[FALLBACK_MODEL]!, known: false, model: canonical };
}

export type UsageCost = {
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  costRub: number;
  priceKnown: boolean;
};

function tokens(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Себестоимость одного вызова модели (без наценки). */
export function usageCost(p: { model: string; promptTokens?: number | null; completionTokens?: number | null }, rate = usdRubRate()): UsageCost {
  const { price, known } = priceForModel(p.model);
  const promptTokens = tokens(p.promptTokens);
  const completionTokens = tokens(p.completionTokens);
  const costUsd = (promptTokens * price.inputPerM + completionTokens * price.outputPerM) / 1_000_000;
  return { promptTokens, completionTokens, costUsd, costRub: costUsd * rate, priceKnown: known };
}

/**
 * Кредиты за ответ: себестоимость в рублях × наценка, переводим в кредиты и округляем вверх,
 * но не меньше 1. Обычный ответ стоит доли рубля - значит 1 кредит; дробный остаток не копим.
 */
export function creditsForCost(costRub: number, markup = AI_CREDIT_MARKUP): number {
  const rub = Number.isFinite(costRub) && costRub > 0 ? costRub * markup : 0;
  return Math.max(1, Math.ceil(rub / RUB_PER_CREDIT - 1e-9));
}
