/**
 * Озвучка по сохранённому voice ID (MCP list_voices, estimate_voiceover, generate_voiceover).
 * Чистые расчёты и проверки - без базы, чтобы удобно тестировать.
 */
import { estimateSpeechSeconds } from "./avatar-video";

/** Озвучка считается как этап озвучки сюжетного ролика: 4 кредита за каждые начатые 30 секунд речи. */
export const VOICEOVER_CREDITS_PER_30S = 4;
export const VOICEOVER_TEXT_MAX = 3000;
export const VOICEOVER_LANGUAGES = ["ru", "en"] as const;
export type VoiceoverLanguage = (typeof VOICEOVER_LANGUAGES)[number];

export type VoiceoverEstimate = {
  estimatedSeconds: number;
  estimatedCredits: number;
};

/** Стоимость до запуска: по длине текста (около 11 символов в секунду), минимум 1 кредит. */
export function estimateVoiceover(text: string): VoiceoverEstimate {
  const estimatedSeconds = estimateSpeechSeconds(text);
  const estimatedCredits = Math.max(
    1,
    Math.ceil((VOICEOVER_CREDITS_PER_30S * estimatedSeconds) / 30 - 1e-9),
  );
  return { estimatedSeconds, estimatedCredits };
}

export type SavedVoice = {
  voiceId: string;
  name: string;
  language: string | null;
  gender: string | null;
  description?: string | null;
  previewUrl: string | null;
  source: "builtin" | "saved" | "cloned";
  /** true - свой клонированный голос пользователя. */
  own?: boolean;
};

export type CatalogVoice = {
  voiceId: string;
  catalogName: string;
  name: string;
  gender: "male" | "female" | "neutral";
  style: string;
};

/** Стабильный каталог голосов модуля озвучки xReels. Один voiceId всегда даёт один и тот же голос. */
export const CATALOG_VOICES: readonly CatalogVoice[] = [
  {
    voiceId: "pNInz6obpgDQGcFmaJgB",
    catalogName: "Adam",
    name: "Энергичный",
    gender: "male",
    style: "мужской, живой",
  },
  {
    voiceId: "Xb7hH8MSUJpSbSDYk0k2",
    catalogName: "Alice",
    name: "Ясный",
    gender: "female",
    style: "женский, чёткий",
  },
  {
    voiceId: "pqHfZKP75CvOlQylNhV4",
    catalogName: "Bill",
    name: "Мудрый",
    gender: "male",
    style: "мужской, зрелый, ровный",
  },
  {
    voiceId: "nPczCjzI2devNBz1zQrb",
    catalogName: "Brian",
    name: "Глубокий",
    gender: "male",
    style: "мужской, глубокий, спокойный",
  },
  {
    voiceId: "N2lVS1w4EtoT3dr4eOWO",
    catalogName: "Callum",
    name: "Хриплый",
    gender: "male",
    style: "мужской, с характером",
  },
  {
    voiceId: "IKne3meq5aSn9XLyUdCD",
    catalogName: "Charlie",
    name: "Уверенный",
    gender: "male",
    style: "мужской, глубокий",
  },
  {
    voiceId: "iP95p4xoKVk53GoZ742B",
    catalogName: "Chris",
    name: "Дружелюбный",
    gender: "male",
    style: "мужской, открытый",
  },
  {
    voiceId: "onwK4e9ZLuTAKqWW03F9",
    catalogName: "Daniel",
    name: "Диктор",
    gender: "male",
    style: "мужской, ведущий",
  },
  {
    voiceId: "cjVigY5qzO86Huf0OWal",
    catalogName: "Eric",
    name: "Сдержанный",
    gender: "male",
    style: "мужской, ровный",
  },
  {
    voiceId: "JBFqnCBsd6RMkjVDRZzb",
    catalogName: "George",
    name: "Рассказчик",
    gender: "male",
    style: "мужской, тёплый",
  },
  {
    voiceId: "SOYHLrjzK2X1ezoPC6cr",
    catalogName: "Harry",
    name: "Смелый",
    gender: "male",
    style: "мужской, напористый",
  },
  {
    voiceId: "cgSgspJ2msm6clMCkdW9",
    catalogName: "Jessica",
    name: "Живой",
    gender: "female",
    style: "женский, тёплый",
  },
  {
    voiceId: "FGY2WhTYpPnrIDTdsKH5",
    catalogName: "Laura",
    name: "Мягкий",
    gender: "female",
    style: "женский, мягкий",
  },
  {
    voiceId: "TX3LPaxmHKxFdv7VOQHJ",
    catalogName: "Liam",
    name: "Яркий",
    gender: "male",
    style: "мужской, энергичный",
  },
  {
    voiceId: "pFZP5JQG7iQjIQuC4Bku",
    catalogName: "Lily",
    name: "Нежный",
    gender: "female",
    style: "женский, спокойный",
  },
  {
    voiceId: "XrExE9yKIg1WjnnlVkGX",
    catalogName: "Matilda",
    name: "Тёплый",
    gender: "female",
    style: "женский, дружелюбный",
  },
  {
    voiceId: "SAz9YHcvj6GT2YYXdXww",
    catalogName: "River",
    name: "Спокойный",
    gender: "neutral",
    style: "ровный, спокойный",
  },
  {
    voiceId: "CwhRBWXzGAHq8TQ4Fs17",
    catalogName: "Roger",
    name: "Уверенный диктор",
    gender: "male",
    style: "мужской, уверенный",
  },
  {
    voiceId: "EXAVITQu4vr4xnSDxMaL",
    catalogName: "Sarah",
    name: "Светлый",
    gender: "female",
    style: "женский, светлый",
  },
  {
    voiceId: "bIHbv24MWmeRgasZH58o",
    catalogName: "Will",
    name: "Молодой",
    gender: "male",
    style: "мужской, молодой",
  },
];

export function findCatalogVoice(raw: string): CatalogVoice | null {
  const q = raw.trim();
  if (!q) return null;
  const lower = q.toLowerCase();
  return (
    CATALOG_VOICES.find(
      (v) =>
        v.voiceId === q || v.catalogName.toLowerCase() === lower || v.name.toLowerCase() === lower,
    ) ?? null
  );
}

export function builtinVoices(): SavedVoice[] {
  return CATALOG_VOICES.map((v) => ({
    voiceId: v.voiceId,
    name: v.name,
    language: "ru",
    gender: v.gender,
    description: v.style,
    previewUrl: null,
    source: "builtin" as const,
  }));
}

export function isBuiltinVoiceId(id: string): boolean {
  return CATALOG_VOICES.some((v) => v.voiceId === id);
}

/** Идентификатор голоса: буквы, цифры, дефис и подчёркивание. */
export function isVoiceIdShape(id: string): boolean {
  return /^[A-Za-z0-9_-]{6,80}$/.test(id);
}

/** Убирает названия сторонних сервисов из любых текстов, которые уходят наружу. */
export function neutralVoiceText(s: string | null | undefined): string | null {
  if (!s) return null;
  const out = s
    .replace(
      /eleven\s*labs|elevenlabs|heygen|yandex|speechkit|ruaccent|grok|zernio|kie\.ai|\bkie\b|minimax|fish\s*audio|seed[-\s]?audio|bytedance|gemini/gi,
      "",
    )
    .replace(/\s{2,}/g, " ")
    .trim();
  return out || null;
}
