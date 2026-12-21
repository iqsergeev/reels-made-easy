/**
 * Активная тема чата OKI: если человек уже начал конкретную функцию или сценарий,
 * короткий уточняющий вопрос («И что делать?») продолжает эту тему, а не получает общий стартовый ответ.
 */
import { detectOkiNextFromUser } from "./oki-next-steps";

export type OkiHistoryTurn = { role: "user" | "assistant"; text: string };

export const OKI_HISTORY_MAX_TURNS = 8;
export const OKI_HISTORY_TEXT_MAX = 1200;

/** В истории есть вопрос человека и ответ OKI. */
export function hasActiveTopic(history?: readonly OkiHistoryTurn[] | null): boolean {
  if (!history?.length) return false;
  return history.some((t) => t.role === "assistant" && t.text.trim().length > 0) && history.some((t) => t.role === "user" && t.text.trim().length > 0);
}

/** Короткое продолжение без явной смены темы (не чип и не новая функция). */
export function isActiveTopicFollowUp(question: string, history?: readonly OkiHistoryTurn[] | null): boolean {
  if (!hasActiveTopic(history)) return false;
  const q = question.trim();
  if (!q || q.length > 120) return false;
  return detectOkiNextFromUser(q) === null;
}

/** Блок для системного промпта: правило держать тему и последние ходы. */
export function activeTopicPromptBlock(history?: readonly OkiHistoryTurn[] | null, lang: "ru" | "en" = "ru"): string | null {
  if (!hasActiveTopic(history)) return null;
  const lines = (history ?? [])
    .slice(-OKI_HISTORY_MAX_TURNS)
    .map((t) => (t.role === "user" ? (lang === "en" ? "User: " : "Человек: ") : "OKI: ") + t.text.replace(/\s+/g, " ").trim().slice(0, OKI_HISTORY_TEXT_MAX));
  const rule =
    lang === "en"
      ? "If the person already started a specific feature or scenario in this chat, always continue that exact topic and its next step. Do not switch to generic onboarding unless the person explicitly asks to switch."
      : "Если человек уже начал в этом чате конкретную функцию или сценарий, всегда продолжай именно эту тему и её следующий шаг. Не переходи на общий старт («прикрепи видео», «база знаний») и не меняй тему, пока человек сам явно не попросит.";
  return [rule, lang === "en" ? "Recent chat:" : "Последние ходы чата:", ...lines].join("\n");
}
