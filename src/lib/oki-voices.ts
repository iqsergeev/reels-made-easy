/**
 * Белый список голосов OKI: нейтральные имена, без сторонних сервисов.
 * Идентификаторы проверяются на сервере; что не из списка - отбрасывается.
 * Дефолт - Adam (мужской, энергичный), как в черновике #377.
 */
export const OKI_VOICE_ID_RIVER = "SAz9YHcvj6GT2YYXdXww";
export const OKI_VOICE_ID_ADAM = "pNInz6obpgDQGcFmaJgB";

/** Голос по умолчанию: Adam, id pNInz6obpgDQGcFmaJgB. */
export const OKI_DEFAULT_VOICE_ID = OKI_VOICE_ID_ADAM;

export const OKI_VOICE_STORAGE_KEY = "xreels-oki-voice-id";

export type OkiVoiceGender = "male" | "female" | "neutral";

export type OkiVoiceOption = {
  id: string;
  gender: OkiVoiceGender;
  name: { ru: string; en: string };
  hint: { ru: string; en: string };
};

export const OKI_VOICES: readonly OkiVoiceOption[] = [
  {
    id: OKI_VOICE_ID_ADAM,
    gender: "male",
    name: { ru: "Энергичный", en: "Energetic" },
    hint: { ru: "мужской, живой", en: "male, lively" },
  },
  {
    id: "IKne3meq5aSn9XLyUdCD",
    gender: "male",
    name: { ru: "Уверенный", en: "Confident" },
    hint: { ru: "мужской, глубокий", en: "male, deep" },
  },
  {
    id: "TX3LPaxmHKxFdv7VOQHJ",
    gender: "male",
    name: { ru: "Яркий", en: "Lively" },
    hint: { ru: "мужской, энергичный", en: "male, energetic" },
  },
  {
    id: OKI_VOICE_ID_RIVER,
    gender: "neutral",
    name: { ru: "Спокойный", en: "Calm" },
    hint: { ru: "ровный, спокойный", en: "even and calm" },
  },
  {
    id: "Xb7hH8MSUJpSbSDYk0k2",
    gender: "female",
    name: { ru: "Ясный", en: "Clear" },
    hint: { ru: "женский, чёткий", en: "female, clear" },
  },
  {
    id: "cgSgspJ2msm6clMCkdW9",
    gender: "female",
    name: { ru: "Живой", en: "Bright" },
    hint: { ru: "женский, тёплый", en: "female, warm" },
  },
] as const;


const ALLOWED = new Set(OKI_VOICES.map((v) => v.id));

export function isAllowedOkiVoiceId(id: string | null | undefined): id is string {
  return Boolean(id && ALLOWED.has(id));
}

/** Любое чужое или пустое значение заменяем на голос по умолчанию. */
export function resolveOkiVoiceId(raw: string | null | undefined): string {
  const id = typeof raw === "string" ? raw.trim() : "";
  return isAllowedOkiVoiceId(id) ? id : OKI_DEFAULT_VOICE_ID;
}

export function okiVoiceById(id: string | null | undefined): OkiVoiceOption {
  const resolved = resolveOkiVoiceId(id);
  return OKI_VOICES.find((v) => v.id === resolved) ?? OKI_VOICES[0]!;
}

export function readStoredOkiVoiceId(): string {
  if (typeof window === "undefined") return OKI_DEFAULT_VOICE_ID;
  try {
    return resolveOkiVoiceId(window.localStorage.getItem(OKI_VOICE_STORAGE_KEY));
  } catch {
    return OKI_DEFAULT_VOICE_ID;
  }
}

export function writeStoredOkiVoiceId(id: string) {
  const resolved = resolveOkiVoiceId(id);
  try {
    window.localStorage.setItem(OKI_VOICE_STORAGE_KEY, resolved);
  } catch {
    /* приватный режим */
  }
  return resolved;
}

export function parseSettingsVoiceId(settings: unknown): string {
  if (!settings || typeof settings !== "object") return OKI_DEFAULT_VOICE_ID;
  const raw = (settings as { okiVoiceId?: unknown }).okiVoiceId;
  return resolveOkiVoiceId(typeof raw === "string" ? raw : null);
}

export function mergeSettingsVoiceId(settings: unknown, voiceId: string): Record<string, unknown> {
  const base = settings && typeof settings === "object" && !Array.isArray(settings) ? { ...(settings as Record<string, unknown>) } : {};
  base["okiVoiceId"] = resolveOkiVoiceId(voiceId);
  return base;
}
