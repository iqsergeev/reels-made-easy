/**
 * Клонирование голоса из разрешённого аудиореференса (MCP clone_voice, delete_voice).
 * Чистые расчёты и проверки - без базы, чтобы удобно тестировать.
 */

/** Стоимость создания своего голоса вместе с образцом для прослушивания, в кредитах. */
export const VOICE_CLONE_CREDITS = 10;
/** Сколько своих голосов можно хранить одному пользователю. */
export const VOICE_CLONE_MAX_PER_USER = 20;
export const VOICE_CLONE_NAME_MAX = 80;
/** Референс: от 3 до 30 секунд. Длиннее 30 секунд - берём первые 30. */
export const VOICE_REF_MIN_SECONDS = 3;
export const VOICE_REF_MAX_SECONDS = 30;
export const VOICE_REF_MAX_BYTES = 15 * 1024 * 1024;
/** Фраза образца для прослушивания. */
export const VOICE_CLONE_PREVIEW_TEXT =
  "Привет! Это образец моего голоса. Этим голосом можно озвучивать реплики в кадре и за кадром.";

export const CLONED_VOICE_ID_RE = /^xv_[a-z0-9]{16,40}$/;

export function isClonedVoiceId(id: string): boolean {
  return CLONED_VOICE_ID_RE.test(id.trim());
}

export function newClonedVoiceId(randomHex: string): string {
  return (
    "xv_" +
    randomHex
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 20)
  );
}

export function cleanVoiceName(raw: string | undefined): string | null {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s || s.length > VOICE_CLONE_NAME_MAX) return null;
  return s;
}

/** Текст для синтеза: без кавычек, которые ломают формулировку задания. */
export function quoteSafeText(text: string): string {
  return text
    .replace(/["«»„“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Задание на озвучку голосом из референса: только речь, без музыки и эффектов. */
export function cloneSpeechPrompt(spokenText: string, language: "ru" | "en"): string {
  const lang = language === "ru" ? "на русском языке" : "in English";
  return (
    "Сухая студийная запись, без музыки и звуковых эффектов. Один диктор говорит голосом из первого референса (reference audio 1), " +
    lang +
    ', спокойно и чётко: "' +
    quoteSafeText(spokenText) +
    '"'
  );
}

export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  )
    return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Публичная https-ссылка на аудио. */
export function isPublicHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !isPrivateHost(u.hostname);
  } catch {
    return false;
  }
}
