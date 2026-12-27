/**
 * Общие типы мультипровайдерного роутера генераций xReels.
 * Клиентский UI никогда не получает и не отображает ProviderId - это строго серверная маршрутизация.
 */
import type { KieRefs } from "../kie-client.server";

export type ProviderId =
  | "kie"
  | "fal"
  | "reapi"
  | "poyo"
  | "apimart"
  | "runware"
  | "higgsfield";

export const ALL_PROVIDER_IDS: readonly ProviderId[] = [
  "kie",
  "fal",
  "reapi",
  "poyo",
  "apimart",
  "runware",
  "higgsfield",
];

/** Ценовой уровень модели: базовый (2.0x) или топовый (2.5x). */
export type PricingTier = "base" | "top";

/** Единица тарификации провайдера: за 1 картинку или за 1 секунду видео/аватара. */
export type BillingUnit = "image" | "second";

export type ProviderErrorCode =
  | "no_credits"
  | "auth"
  | "busy"
  | "provider"
  | "not_configured"
  | "unavailable"
  | "refs";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type ProviderTaskRequest = {
  model: string;
  prompt: string;
  aspect: string;
  params: Record<string, unknown>;
  refs: KieRefs;
};

export type ProviderOffer = {
  provider: ProviderId;
  /** Внутренний id модели в xReels (см. CONTENT_MODELS). */
  modelId: string;
  /** Id/endpoint модели на стороне провайдера. */
  providerModelId: string;
  /** Вариант разрешения: "1K" | "2K" | "4K" | "480p" | "720p" | "1080p". */
  variant: string;
  unit: BillingUnit;
  /** Закупочная стоимость у провайдера в USD за 1 единицу (без наценки). */
  costUsd: number;
  /**
   * Закупочная цена входного видео в USD/с (для HappyWan Prime, где входное видео
   * тарифицируется отдельно от выходного).
   */
  inputVideoCostUsd?: number;
  /**
   * Закупочная цена в USD/с при наличии видео-референсов (для Seedance, где ставка
   * умножается на (duration + inputVideoSeconds)).
   */
  withVideoCostUsd?: number;
  /** Пометка канала у провайдера (Standard / Eco / Ext / Official). */
  channelNote?: string;
  /** Приоритет при равной цене (меньше = предпочтительнее по надёжности). */
  priority: number;
};

export type ProviderCreateSuccess = {
  ok: true;
  provider: ProviderId;
  /** Сырой идентификатор задачи у провайдера. */
  taskId: string;
  /**
   * Значение для колонки generated_content.task_id.
   * Для kie совпадает с taskId (обратная совместимость), для остальных имеет префикс "<provider>:...".
   */
  storedTaskId: string;
  meta?: Record<string, unknown>;
};

export type ProviderCreateFailure = {
  ok: false;
  provider: ProviderId;
  error: ProviderErrorCode;
  httpStatus?: number;
  message: string;
  /** Можно ли переключиться на запасного провайдера по этой ошибке. */
  retryable: boolean;
};

export type ProviderCreateResult = ProviderCreateSuccess | ProviderCreateFailure;

export type ProviderTaskState =
  | { state: "pending" }
  | { state: "success"; urls: string[] }
  | { state: "fail"; message: string };

export type ProviderBalance = {
  available: boolean;
  /** Баланс в USD (если провайдер отдаёт его по API). */
  balanceUsd?: number;
  /** Сырое значение кредитов провайдера. */
  rawCredits?: number;
  checkedAt: string;
};

export interface ProviderAdapter {
  readonly id: ProviderId;
  isConfigured(env?: Record<string, string | undefined>): boolean;
  supportsModel(modelId: string): boolean;
  createTask(
    req: ProviderTaskRequest,
    offer: ProviderOffer,
    fetchImpl?: FetchLike,
  ): Promise<ProviderCreateResult>;
  getTask(taskId: string, fetchImpl?: FetchLike): Promise<ProviderTaskState>;
  getBalance?(fetchImpl?: FetchLike): Promise<ProviderBalance>;
}

export type RoutingCandidate = {
  offer: ProviderOffer;
  clientCreditsPerUnit: number;
  /** Отношение закупки кандидата к минимальной закупке (1.0 = самый дешёвый). */
  ratioToBest: number;
  /** Проходит ли защитный потолок MAX_FALLBACK_COST_RATIO. */
  withinFallbackCap: boolean;
};

export type RoutingDecision = {
  modelId: string;
  variant: string;
  tier: PricingTier;
  markupMultiplier: number;
  bestOffer: ProviderOffer;
  /** Все доступные предложения активных провайдеров, отсортированные от дешёвого к дорогому. */
  candidates: RoutingCandidate[];
  /** Запасные провайдеры, проходящие потолок себестоимости. */
  fallbackCandidates: RoutingCandidate[];
  /** Запасные провайдеры, отброшенные из-за превышения потолка себестоимости. */
  blockedFallbacks: RoutingCandidate[];
};
