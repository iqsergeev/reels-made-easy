import { aiProvider } from "./ai-client.server";
import { openaiConfigured } from "./openai-client.server";
import type { OkiTextChatMode } from "./ai-models";

/** Показываем настройку маршрута, не проверяем квоту или доступ к отдельным моделям. */
export function okiTextMode(): OkiTextChatMode {
  if (openaiConfigured()) return "openai-smart";
  if (aiProvider() === "xai") return "grok";
  if (process.env["LOVABLE_API_KEY"]?.trim()) return "openai-smart";
  return "unavailable";
}
