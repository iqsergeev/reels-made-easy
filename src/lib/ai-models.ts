/**
 * Выбор модели ИИ в поле ввода «Чата» (кнопка с искрой и стрелкой).
 *
 * live = модель, которую бэкенд реально умеет вызвать через шлюз ИИ (Lovable AI Gateway,
 * ключ LOVABLE_API_KEY на сервере). Остальные показываются в списке, но выключены с меткой «Скоро».
 * Сейчас в шлюзе есть только модели OpenAI и Google: Grok (xAI) и Claude (Anthropic) там нет,
 * отдельного ключа xAI в проекте тоже нет.
 */

export type AiProvider = "grok" | "anthropic" | "google" | "openai";

/** 4 уровня цены как в образце: Дёшево / Средняя цена / Дорого / Очень дорого. */
export type PriceTier = "cheap" | "medium" | "expensive" | "very_expensive";

/** Минимальный тариф xReels: у нас два уровня - демо (без оплаты) и «Подписка xReels». */
export type MinPlan = "all" | "subscription";

export type GatewayCall = { surface: "responses" | "chat"; model: string };

export type AiModelOption = {
  id: string;
  provider: AiProvider;
  name: string;
  price: PriceTier;
  plan: MinPlan;
  /** null - бэкенд не может вызвать модель: в списке выключена, метка «Скоро». */
  gateway: GatewayCall | null;
};

export const SMART_MODEL_ID = "smart";

/** Флагман и быстрая модель, между которыми выбирает «Смарт-режим» (те же, что чат использует сейчас). */
export const SMART_FLAGSHIP: GatewayCall = { surface: "responses", model: "openai/gpt-6-astra" };
export const SMART_FAST: GatewayCall = { surface: "responses", model: "openai/gpt-5.4-mini" };

export const AI_PROVIDER_ORDER: AiProvider[] = ["grok", "anthropic", "google", "openai"];

export const AI_PROVIDER_NAMES: Record<AiProvider, string> = {
  grok: "Grok",
  anthropic: "Claude",
  google: "Gemini",
  openai: "GPT",
};

export const AI_MODELS: AiModelOption[] = [
  // Grok (xAI): все текущие текстовые модели из docs.x.ai/developers/models. Ключа xAI нет - «Скоро».
  {
    id: "grok-4.7",
    provider: "grok",
    name: "Grok 4.7",
    price: "medium",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "grok-4.6",
    provider: "grok",
    name: "Grok 4.6",
    price: "medium",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "grok-4.5",
    provider: "grok",
    name: "Grok 4.5",
    price: "medium",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "grok-4.3",
    provider: "grok",
    name: "Grok 4.3",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  {
    id: "grok-4.20-reasoning",
    provider: "grok",
    name: "Grok 4.20 Reasoning",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  {
    id: "grok-4.20-non-reasoning",
    provider: "grok",
    name: "Grok 4.20 Non-Reasoning",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  {
    id: "grok-4.20-multi-agent",
    provider: "grok",
    name: "Grok 4.20 Multi-Agent",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  // Claude (Anthropic) - из образца владельца. В шлюзе нет поверхности Anthropic - «Скоро».
  {
    id: "claude-haiku-5.5",
    provider: "anthropic",
    name: "Haiku 5.5",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  {
    id: "claude-sonnet-5.5",
    provider: "anthropic",
    name: "Sonnet 5.5",
    price: "medium",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "claude-opus-5.5",
    provider: "anthropic",
    name: "Opus 5.5",
    price: "expensive",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "claude-fable-5.1",
    provider: "anthropic",
    name: "Fable 5.1",
    price: "very_expensive",
    plan: "subscription",
    gateway: null,
  },
  // Gemini (Google) - есть в шлюзе, но только через Chat Completions.
  {
    id: "gemini-3.8-flash",
    provider: "google",
    name: "Gemini 3.8 Flash",
    price: "cheap",
    plan: "all",
    gateway: { surface: "chat", model: "google/gemini-3.8-flash" },
  },
  {
    id: "gemini-3.1-pro",
    provider: "google",
    name: "Gemini 3.1 Pro",
    price: "expensive",
    plan: "subscription",
    gateway: { surface: "chat", model: "google/gemini-3.1-pro-preview" },
  },
  // GPT (OpenAI) - из образца владельца. В шлюзе есть openai/gpt-6-astra и gpt-5.6-luna/sol, но не GPT-6 Luna и не 6.2 - «Скоро».
  {
    id: "gpt-6-luna",
    provider: "openai",
    name: "GPT-6 Luna",
    price: "cheap",
    plan: "all",
    gateway: null,
  },
  {
    id: "gpt-6.2-sol",
    provider: "openai",
    name: "GPT-6.2 Sol",
    price: "expensive",
    plan: "subscription",
    gateway: null,
  },
  {
    id: "gpt-6.2-astra",
    provider: "openai",
    name: "GPT-6.2 Astra",
    price: "very_expensive",
    plan: "subscription",
    gateway: null,
  },
];

export type AiModelChoice = string;

export function findAiModel(id: string | null | undefined): AiModelOption | null {
  if (!id || id === SMART_MODEL_ID) return null;
  return AI_MODELS.find((m) => m.id === id) ?? null;
}

/** Можно ли выбрать: «Смарт-режим» или живая модель. */
export function isSelectableAiModel(id: string | null | undefined): boolean {
  if (id === SMART_MODEL_ID) return true;
  return Boolean(findAiModel(id)?.gateway);
}

/** Нормализует сохранённый выбор: неизвестное или «Скоро» -> «Смарт-режим». */
export function normalizeAiModelChoice(id: unknown): AiModelChoice {
  return typeof id === "string" && isSelectableAiModel(id) ? id : SMART_MODEL_ID;
}

const SCRIPT_RE =
  /сценар|скрипт|script|хук|hook|заголов|headline|caption|описани[ея] (к|для) (рилс|пост)|придумай|напиши (текст|пост|рилс)/i;

export type SmartRoute = "fast" | "flagship";

/**
 * «Смарт-режим»: короткие реплики и простые вопросы - быстрая модель,
 * сценарии, хуки, тексты и длинные запросы - флагман.
 */
export function smartRoute(question: string, opts: { casual?: boolean } = {}): SmartRoute {
  const q = question.trim();
  if (opts.casual) return "fast";
  if (SCRIPT_RE.test(q)) return "flagship";
  if (q.length <= 80) return "fast";
  return "flagship";
}

/** Какую модель шлюза вызвать для выбора пользователя и вопроса. */
export function resolveGatewayCall(
  choice: unknown,
  question: string,
  opts: { casual?: boolean } = {},
): GatewayCall {
  const id = normalizeAiModelChoice(choice);
  const picked = findAiModel(id);
  if (picked?.gateway) return picked.gateway;
  return smartRoute(question, opts) === "fast" ? SMART_FAST : SMART_FLAGSHIP;
}

export const AI_MODEL_METADATA_KEY = "chat_ai_model";
