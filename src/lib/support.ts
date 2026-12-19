/**
 * Общие типы, константы и разбор ответа ИИ для системы поддержки xReels
 * (встроенный чат в кабинете + Telegram-бот @xReels_support_bot).
 */

export const SUPPORT_KINDS = ["question", "feedback", "bug"] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export const SUPPORT_SEVERITIES = ["low", "medium", "high"] as const;
export type SupportSeverity = (typeof SUPPORT_SEVERITIES)[number];

export type SupportSource = "cabinet" | "telegram";

export const SUPPORT_MESSAGE_MAX_CHARS = 2000;

export const SUPPORT_START_REPLY =
  "Привет! Это бот поддержки xReels. Напиши свой вопрос или проблему - отвечу сразу. Если это реальный баг, передам команде на исправление.";

export type SupportClassification = {
  kind: SupportKind;
  isObjectiveBug: boolean;
  severity: SupportSeverity;
  summary: string;
  reply: string;
};

export type SupportMessageItem = {
  id: string;
  role: "user" | "assistant";
  kind: SupportKind;
  content: string;
  isObjectiveBug: boolean;
  escalated: boolean;
  createdAt: string;
};

export function isSupportKind(v: unknown): v is SupportKind {
  return typeof v === "string" && (SUPPORT_KINDS as readonly string[]).includes(v);
}

export function isSupportSeverity(v: unknown): v is SupportSeverity {
  return typeof v === "string" && (SUPPORT_SEVERITIES as readonly string[]).includes(v);
}

/** Приводим текст к правилам xReels: только короткое тире "-", никаких сторонних названий. */
export function sanitizeSupportText(text: string): string {
  return text
    .replace(/[—–]/g, "-")
    .replace(/\b(OpenAI|Grok|xAI|Zernio|Kie\.ai|ElevenLabs|Lovable|Supabase|Cloudflare)\b/gi, "xReels")
    .replace(/\s+\n/g, "\n")
    .trim();
}

export function fallbackSupportReply(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "Got your message! Something slowed down on our side, so I saved it for the team. You can also write again in a minute or reach us at @xReels_support_bot.";
  }
  return "Получил твоё сообщение! Сейчас ответ задержался, но я уже сохранил обращение. Попробуй написать ещё раз через минуту или напиши в @xReels_support_bot.";
}

/** Разбирает JSON-ответ классификатора/поддержки и гарантирует корректные поля. */
export function parseSupportClassification(
  raw: string,
  options?: { fallbackKind?: SupportKind | undefined; lang?: "ru" | "en" | undefined },
): SupportClassification {
  const fallbackKind = options?.fallbackKind ?? "question";
  const lang = options?.lang ?? "ru";
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const kind: SupportKind = isSupportKind(parsed["kind"]) ? parsed["kind"] : fallbackKind;
    const isObjectiveBug = parsed["isObjectiveBug"] === true;
    const severity: SupportSeverity = isSupportSeverity(parsed["severity"])
      ? parsed["severity"]
      : isObjectiveBug
        ? "medium"
        : "low";
    const summaryRaw = typeof parsed["summary"] === "string" ? parsed["summary"] : "";
    const replyRaw = typeof parsed["reply"] === "string" ? parsed["reply"] : "";
    const summary = sanitizeSupportText(summaryRaw).slice(0, 200);
    const reply = sanitizeSupportText(replyRaw) || fallbackSupportReply(lang);
    return {
      kind: isObjectiveBug ? "bug" : kind,
      isObjectiveBug,
      severity,
      summary,
      reply,
    };
  } catch {
    const reply = sanitizeSupportText(cleaned) || fallbackSupportReply(lang);
    return {
      kind: fallbackKind,
      isObjectiveBug: false,
      severity: "low",
      summary: "",
      reply,
    };
  }
}
