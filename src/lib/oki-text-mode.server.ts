import { aiProvider } from "./ai-client.server";
import type { OkiTextChatMode } from "./ai-models";

/** Показываем настройку маршрута, не проверяем квоту или доступ к отдельным моделям. */
export function okiTextMode(): OkiTextChatMode {
  if (aiProvider() === "xai") return "grok";
  if (process.env["LOVABLE_API_KEY"]?.trim()) return "openai-smart";
  return "unavailable";
}
