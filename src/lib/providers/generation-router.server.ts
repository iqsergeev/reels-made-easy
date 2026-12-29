/**
 * Мультипровайдерный роутер генераций xReels (сервер).
 *
 * Логика:
 *  1. Определяет активных провайдеров (настроен API-ключ и нет флага отключения).
 *  2. Выбирает минимальную закупочную цену среди активных провайдеров.
 *  3. При ошибке создания задачи (429 / 5xx / нулевой баланс / auth) автоматически
 *     переключается на следующего по цене провайдера в пределах защитного потолка
 *     MAX_FALLBACK_COST_RATIO (1.3x), чтобы никогда не генерировать в минус.
 *  4. Поллинг задачи идёт через адаптер того провайдера, который создал задачу.
 */
import { contentModel, effectiveImageSize, videoQualities } from "../content-models";
import { apimartAdapter } from "./adapters/apimart.adapter";
import { falAdapter } from "./adapters/fal.adapter";
import { kieAdapter } from "./adapters/kie.adapter";
import { poyoAdapter } from "./adapters/poyo.adapter";
import { reapiAdapter } from "./adapters/reapi.adapter";
import { runwareAdapter } from "./adapters/runware.adapter";
import {
  MAX_FALLBACK_COST_RATIO,
  buildRoutingDecision,
  generationUsdRubRate,
} from "./generation-pricing";
import {
  ALL_PROVIDER_IDS,
  type FetchLike,
  type ProviderAdapter,
  type ProviderErrorCode,
  type ProviderId,
  type ProviderOffer,
  type ProviderTaskRequest,
  type ProviderTaskState,
  type RoutingDecision,
} from "./types";

export const PROVIDER_PARAM = "_provider";
export const PROVIDER_TASK_ID_PARAM = "_provider_task_id";

export const DEFAULT_ADAPTERS: Readonly<Partial<Record<ProviderId, ProviderAdapter>>> = {
  kie: kieAdapter,
  fal: falAdapter,
  reapi: reapiAdapter,
  poyo: poyoAdapter,
  apimart: apimartAdapter,
  runware: runwareAdapter,
};

export function isProviderDisabled(
  provider: ProviderId,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const flag = env[`PROVIDER_${provider.toUpperCase()}_DISABLED`]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes(provider);
}

/** Список провайдеров, у которых есть адаптер, задан API-ключ и нет флага отключения. */
export function getActiveProviders(
  env: Record<string, string | undefined> = process.env,
  adapters: Readonly<Partial<Record<ProviderId, ProviderAdapter>>> = DEFAULT_ADAPTERS,
): ProviderId[] {
  const active: ProviderId[] = [];
  for (const id of ALL_PROVIDER_IDS) {
    const adapter = adapters[id];
    if (!adapter) continue;
    if (isProviderDisabled(id, env)) continue;
    if (adapter.isConfigured(env)) active.push(id);
  }
  return active;
}

export function isAnyGenerationProviderConfigured(
  env: Record<string, string | undefined> = process.env,
  adapters: Readonly<Partial<Record<ProviderId, ProviderAdapter>>> = DEFAULT_ADAPTERS,
): boolean {
  return getActiveProviders(env, adapters).length > 0;
}

/** Определяет вариант разрешения ("1K", "4K", "720p" и т.п.) из запроса генерации. */
export function resolveRequestVariant(req: ProviderTaskRequest): string {
  const model = contentModel(req.model);
  if (model.group === "image") {
    const rawSize =
      typeof req.params["size"] === "string" && req.params["size"] ? req.params["size"] : "1K";
    return effectiveImageSize(model, rawSize, req.aspect);
  }
  if (model.group === "avatar") {
    return "720p";
  }
  const qualities = videoQualities(model);
  const rawQ =
    typeof req.params["quality"] === "string" && req.params["quality"]
      ? req.params["quality"]
      : "720p";
  return qualities.includes(rawQ) ? rawQ : (qualities[0] ?? "720p");
}

export type RouteAttempt = {
  provider: ProviderId;
  costUsd: number;
  ok: boolean;
  error?: ProviderErrorCode;
  httpStatus?: number;
  message?: string;
  skippedReason?: "zero_balance" | "fallback_cap_exceeded";
};

export type RouteCreateSuccess = {
  ok: true;
  provider: ProviderId;
  /** Значение для generated_content.task_id (совместимо с legacy для kie). */
  taskId: string;
  /** Сырой id задачи у провайдера (для _provider_task_id и логов). */
  providerTaskId: string;
  offer: ProviderOffer;
  decision: RoutingDecision;
  attempts: RouteAttempt[];
};

export type RouteCreateFailure = {
  ok: false;
  error: ProviderErrorCode;
  message: string;
  decision: RoutingDecision | null;
  attempts: RouteAttempt[];
};

export type RouteCreateResult = RouteCreateSuccess | RouteCreateFailure;

export type RouteCreateOptions = {
  env?: Record<string, string | undefined>;
  adapters?: Readonly<Partial<Record<ProviderId, ProviderAdapter>>>;
  offers?: readonly ProviderOffer[];
  activeProviders?: readonly ProviderId[];
  fxRate?: number;
  maxFallbackCostRatio?: number;
  /** Проверять баланс через adapter.getBalance() до отправки задачи (если метод реализован). */
  checkBalanceBeforeSubmit?: boolean;
  fetchImpl?: FetchLike;
};

/**
 * Выбирает самого дешёвого активного провайдера и создаёт задачу с автоматическим
 * фолбэком в пределах защитного потолка MAX_FALLBACK_COST_RATIO (1.3x).
 */
export async function routeAndCreateTask(
  req: ProviderTaskRequest,
  options: RouteCreateOptions = {},
): Promise<RouteCreateResult> {
  const env = options.env ?? process.env;
  const adapters = options.adapters ?? DEFAULT_ADAPTERS;
  const configured = options.activeProviders ?? getActiveProviders(env, adapters);
  // Референсы из MCP идут через основной адаптер, где передача фото, видео и голоса проверена.
  const activeProviders =
    typeof req.params["_mcp_refs"] === "string" && configured.includes("kie")
      ? configured.filter((id) => id === "kie")
      : configured;
  const fxRate = options.fxRate ?? generationUsdRubRate(env);
  const maxRatio = options.maxFallbackCostRatio ?? MAX_FALLBACK_COST_RATIO;
  const fetchImpl = options.fetchImpl ?? fetch;

  if (!activeProviders.length) {
    return {
      ok: false,
      error: "not_configured",
      message: "No generation provider configured",
      decision: null,
      attempts: [],
    };
  }

  const variant = resolveRequestVariant(req);
  const decision = buildRoutingDecision(
    req.model,
    { variant, ...(options.offers ? { offers: options.offers } : {}) },
    activeProviders,
    fxRate,
    maxRatio,
  );

  if (!decision) {
    return {
      ok: false,
      error: "unavailable",
      message: `No active provider supports model ${req.model} (${variant})`,
      decision: null,
      attempts: [],
    };
  }

  // Русские ударения в промпте видео со встроенной речью: только копия для провайдера, в БД остаётся исходный промпт.
  if (contentModel(req.model).group === "video" && /[а-яёА-ЯЁ]/.test(req.prompt)) {
    const { applyRussianStress } = await import("../russian-stress");
    req = { ...req, prompt: await applyRussianStress(req.prompt, { format: "unicode" }) };
  }

  const eligible = [decision.candidates[0]!, ...decision.fallbackCandidates];
  const attempts: RouteAttempt[] = [];
  let lastError: ProviderErrorCode = "provider";
  let lastMessage = "generation failed";

  for (const candidate of eligible) {
    const { offer } = candidate;
    const adapter = adapters[offer.provider];
    if (!adapter || !adapter.supportsModel(req.model)) {
      continue;
    }
    // Этот адаптер не передаёт видео- и аудиореференсы: не теряем их молча.
    if (offer.provider === "runware" && (req.refs.videoRefs?.length || req.refs.audioRefs?.length)) continue;

    if (options.checkBalanceBeforeSubmit && adapter.getBalance) {
      const bal = await adapter
        .getBalance(fetchImpl)
        .catch((): { available: false; balanceUsd?: number; checkedAt: string } => ({
          available: false,
          checkedAt: "",
        }));
      if (bal.available && typeof bal.balanceUsd === "number" && bal.balanceUsd <= 0) {
        attempts.push({
          provider: offer.provider,
          costUsd: offer.costUsd,
          ok: false,
          error: "no_credits",
          message: "provider balance is zero",
          skippedReason: "zero_balance",
        });
        lastError = "no_credits";
        lastMessage = "provider balance is zero";
        continue;
      }
    }

    const res = await adapter.createTask(req, offer, fetchImpl);
    if (res.ok) {
      attempts.push({ provider: offer.provider, costUsd: offer.costUsd, ok: true });
      return {
        ok: true,
        provider: offer.provider,
        taskId: res.storedTaskId,
        providerTaskId: res.taskId,
        offer,
        decision,
        attempts,
      };
    }

    attempts.push({
      provider: offer.provider,
      costUsd: offer.costUsd,
      ok: false,
      error: res.error,
      ...(res.httpStatus !== undefined ? { httpStatus: res.httpStatus } : {}),
      message: res.message,
    });
    lastError = res.error;
    lastMessage = res.message;

    if (!res.retryable) {
      break;
    }
  }

  // Фиксируем в попытках, если были кандидаты, отброшенные защитным потолком 1.3x
  for (const blocked of decision.blockedFallbacks) {
    attempts.push({
      provider: blocked.offer.provider,
      costUsd: blocked.offer.costUsd,
      ok: false,
      error: "provider",
      message: `fallback blocked: ratio ${blocked.ratioToBest}x > ${maxRatio}x`,
      skippedReason: "fallback_cap_exceeded",
    });
  }

  return {
    ok: false,
    error: lastError,
    message: lastMessage,
    decision,
    attempts,
  };
}

/** Определяет провайдера по метаданным строки (params._provider) или префиксу task_id. */
export function resolveProviderForTask(
  taskId: string,
  params?: unknown,
): { provider: ProviderId; rawTaskId: string } {
  const p =
    params && typeof params === "object" && !Array.isArray(params)
      ? (params as Record<string, unknown>)
      : null;

  const metaProvider = typeof p?.[PROVIDER_PARAM] === "string" ? p[PROVIDER_PARAM] : "";
  if (metaProvider && (ALL_PROVIDER_IDS as readonly string[]).includes(metaProvider)) {
    const provider = metaProvider as ProviderId;
    // Для fal важно сохранить полный taskId с baseAppPath (fal:<owner/app>:<requestId>)
    if (provider === "fal") {
      return { provider, rawTaskId: taskId };
    }
    const metaRawId =
      typeof p?.[PROVIDER_TASK_ID_PARAM] === "string" ? p[PROVIDER_TASK_ID_PARAM] : "";
    return { provider, rawTaskId: metaRawId || taskId };
  }

  for (const id of ALL_PROVIDER_IDS) {
    if (taskId.startsWith(`${id}:`)) {
      return { provider: id, rawTaskId: id === "fal" ? taskId : taskId.slice(id.length + 1) };
    }
  }

  // Все существующие строки в БД без префикса принадлежат Kie.ai.
  return { provider: "kie", rawTaskId: taskId };
}

/** Опрос статуса задачи через адаптер того провайдера, который её создал. */
export async function getRoutedTask(
  taskId: string,
  params?: unknown,
  deps?: {
    adapters?: Readonly<Partial<Record<ProviderId, ProviderAdapter>>>;
    fetchImpl?: FetchLike;
  },
): Promise<ProviderTaskState> {
  const adapters = deps?.adapters ?? DEFAULT_ADAPTERS;
  const { provider, rawTaskId } = resolveProviderForTask(taskId, params);
  const adapter = adapters[provider];
  if (!adapter) {
    return { state: "fail", message: `unsupported provider: ${provider}` };
  }
  return adapter.getTask(rawTaskId, deps?.fetchImpl);
}
