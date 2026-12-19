/** Текст OKI: в шлюзе короткие вопросы идут на быструю модель, сложные на флагман. */
export type GatewayCall = { surface: "responses" | "chat"; model: string };

/** Единственные данные о серверном маршруте, которые получает клиент. */
export type OkiTextChatMode = "grok" | "openai-smart" | "unavailable";

export const SMART_FLAGSHIP: GatewayCall = { surface: "responses", model: "openai/gpt-6-astra" };
export const SMART_FAST: GatewayCall = { surface: "responses", model: "openai/gpt-5.4-mini" };

/** Vision-разбор кадров видео (Instagram Reels -> промпт): строго через OpenAI Responses API. */
export const VIDEO_VISION_ANALYSIS_MODEL = "gpt-6.3-astra";

const SCRIPT_RE =
  /сценар|скрипт|script|хук|hook|заголов|headline|caption|описани[ея] (к|для) (рилс|пост)|придумай|напиши (текст|пост|рилс)/i;

export type SmartRoute = "fast" | "flagship";

export function smartRoute(question: string, opts: { casual?: boolean } = {}): SmartRoute {
  const q = question.trim();
  if (opts.casual) return "fast";
  if (SCRIPT_RE.test(q)) return "flagship";
  return q.length <= 80 ? "fast" : "flagship";
}

/** Старые клиенты могут передать модель, но сервер не разрешает ей переключить провайдера.
 * При xAI callAiModelText использует настроенный Grok вне зависимости от маршрута шлюза. */
export function resolveGatewayCall(
  _legacyChoice: unknown,
  question: string,
  opts: { casual?: boolean } = {},
): GatewayCall {
  return smartRoute(question, opts) === "fast" ? SMART_FAST : SMART_FLAGSHIP;
}
