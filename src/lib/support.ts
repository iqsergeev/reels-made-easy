/**
 * Общие типы, константы, валидация вложений и разбор ответа ИИ для системы поддержки xReels
 * (система тикетов в кабинете + Telegram-бот @xReels_support_bot).
 */

export const SUPPORT_CATEGORIES = ["bug", "question", "suggestion"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

/** Включает legacy-значение "feedback" для обратной совместимости (нормализуется в "suggestion"). */
export const SUPPORT_KINDS = ["question", "suggestion", "bug", "feedback"] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export const SUPPORT_TICKET_STATUSES = ["new", "in_progress", "resolved", "closed"] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const SUPPORT_SEVERITIES = ["low", "medium", "high"] as const;
export type SupportSeverity = (typeof SUPPORT_SEVERITIES)[number];

export type SupportSource = "cabinet" | "telegram";

export const SUPPORT_MESSAGE_MAX_CHARS = 2000;
export const SUPPORT_ATTACHMENT_MAX_COUNT = 3;
export const SUPPORT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const SUPPORT_ATTACHMENT_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export type SupportAttachmentMimeType = (typeof SUPPORT_ATTACHMENT_MIME_TYPES)[number];

export const SUPPORT_START_REPLY =
  "Привет! Это бот поддержки xReels. Напиши свой вопрос или проблему - можно сразу приложить скриншот. Отвечу сразу, а если это реальный баг, создам тикет и передам команде.";

export type SupportAttachment = {
  id: string;
  url: string;
  storagePath?: string | null | undefined;
  name: string;
  mimeType: string;
  sizeBytes: number;
  caption?: string | null | undefined;
};

export type SupportClassification = {
  kind: SupportCategory;
  isObjectiveBug: boolean;
  severity: SupportSeverity;
  summary: string;
  reply: string;
};

export type SupportTicketItem = {
  id: string;
  ticketNumber: number | null;
  kind: SupportCategory;
  status: SupportTicketStatus;
  severity: SupportSeverity;
  summary: string;
  isObjectiveBug: boolean;
  messageCount: number;
  attachmentCount: number;
  lastMessagePreview: string;
  createdAt: string;
  updatedAt: string;
};

export type SupportMessageItem = {
  id: string;
  ticketId?: string | null | undefined;
  role: "user" | "assistant";
  kind: SupportKind;
  content: string;
  isObjectiveBug: boolean;
  escalated: boolean;
  attachments?: SupportAttachment[] | undefined;
  createdAt: string;
};

export function isSupportKind(v: unknown): v is SupportKind {
  return typeof v === "string" && (SUPPORT_KINDS as readonly string[]).includes(v);
}

export function normalizeSupportCategory(v: unknown, fallback: SupportCategory = "question"): SupportCategory {
  if (v === "bug") return "bug";
  if (v === "question") return "question";
  if (v === "suggestion" || v === "feedback") return "suggestion";
  return fallback;
}

export function isSupportTicketStatus(v: unknown): v is SupportTicketStatus {
  return typeof v === "string" && (SUPPORT_TICKET_STATUSES as readonly string[]).includes(v);
}

export function normalizeTicketStatus(v: unknown): SupportTicketStatus {
  if (isSupportTicketStatus(v)) return v;
  if (v === "open") return "new";
  if (v === "escalated") return "in_progress";
  return "new";
}

export function isSupportSeverity(v: unknown): v is SupportSeverity {
  return typeof v === "string" && (SUPPORT_SEVERITIES as readonly string[]).includes(v);
}

export function formatTicketNumber(ticketNumber: number | null | undefined): string {
  if (typeof ticketNumber === "number" && Number.isFinite(ticketNumber) && ticketNumber > 0) {
    return `#${Math.trunc(ticketNumber)}`;
  }
  return "#---";
}

export function isAllowedAttachmentMimeType(mimeType: string): mimeType is SupportAttachmentMimeType {
  return (SUPPORT_ATTACHMENT_MIME_TYPES as readonly string[]).includes(mimeType.toLowerCase());
}

export type AttachmentValidationResult =
  | { ok: true }
  | { ok: false; error: "invalid_type" | "too_large" | "empty_file" };

export function validateSupportAttachmentMeta(input: {
  mimeType: string;
  sizeBytes: number;
}): AttachmentValidationResult {
  if (!isAllowedAttachmentMimeType(input.mimeType)) {
    return { ok: false, error: "invalid_type" };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "empty_file" };
  }
  if (input.sizeBytes > SUPPORT_ATTACHMENT_MAX_BYTES) {
    return { ok: false, error: "too_large" };
  }
  return { ok: true };
}

/** Проверяет безопасный URL вложения (только https://, http:// или относительный /api/support/...). */
export function isSafeAttachmentUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/api/support/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeSupportAttachments(raw: unknown): SupportAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: SupportAttachment[] = [];
  for (const item of raw) {
    if (out.length >= SUPPORT_ATTACHMENT_MAX_COUNT) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const url = typeof obj["url"] === "string" ? obj["url"].trim() : "";
    const storagePath =
      typeof obj["storagePath"] === "string" && obj["storagePath"].trim()
        ? obj["storagePath"].trim().slice(0, 400)
        : null;
    if (!url && !storagePath) continue;
    if (url && !isSafeAttachmentUrl(url)) continue;

    const mimeType =
      typeof obj["mimeType"] === "string" && isAllowedAttachmentMimeType(obj["mimeType"])
        ? obj["mimeType"].toLowerCase()
        : "image/png";
    const sizeBytesRaw = typeof obj["sizeBytes"] === "number" ? obj["sizeBytes"] : 0;
    const sizeBytes =
      Number.isFinite(sizeBytesRaw) && sizeBytesRaw >= 0 && sizeBytesRaw <= SUPPORT_ATTACHMENT_MAX_BYTES
        ? Math.trunc(sizeBytesRaw)
        : 0;
    const nameRaw = typeof obj["name"] === "string" ? obj["name"].trim() : "screenshot.png";
    const name = (nameRaw || "screenshot.png").slice(0, 140);
    const idRaw = typeof obj["id"] === "string" && obj["id"].trim() ? obj["id"].trim() : "";
    const caption =
      typeof obj["caption"] === "string" && obj["caption"].trim()
        ? sanitizeSupportText(obj["caption"]).slice(0, 240)
        : null;

    out.push({
      id: idRaw || `att-${out.length + 1}`,
      url,
      ...(storagePath ? { storagePath } : {}),
      name,
      mimeType,
      sizeBytes,
      ...(caption ? { caption } : {}),
    });
  }
  return out;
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
    return "Got your ticket! Something slowed down on our side, so I saved it for the team. You can also write again in a minute or reach us at @xReels_support_bot.";
  }
  return "Получил твоё обращение! Сейчас ответ задержался, но тикет уже сохранён для команды. Попробуй написать ещё раз через минуту или напиши в @xReels_support_bot.";
}

/** Разбирает JSON-ответ классификатора/поддержки и гарантирует корректные поля. */
export function parseSupportClassification(
  raw: string,
  options?: { fallbackKind?: SupportKind | undefined; lang?: "ru" | "en" | undefined },
): SupportClassification {
  const fallbackKind = normalizeSupportCategory(options?.fallbackKind, "question");
  const lang = options?.lang ?? "ru";
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const kind: SupportCategory = isSupportKind(parsed["kind"])
      ? normalizeSupportCategory(parsed["kind"], fallbackKind)
      : fallbackKind;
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
