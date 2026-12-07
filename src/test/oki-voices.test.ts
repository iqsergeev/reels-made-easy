import { describe, expect, it } from "vitest";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CHANGELOG } from "@/lib/changelog";
import {
  OKI_DEFAULT_VOICE_ID,
  OKI_VOICE_ID_ADAM,
  OKI_VOICE_ID_RIVER,
  OKI_VOICES,
  isAllowedOkiVoiceId,
  mergeSettingsVoiceId,
  parseSettingsVoiceId,
  resolveOkiVoiceId,
} from "@/lib/oki-voices";
import {
  appendOkiTurn,
  applyOkiVoicePreview,
  clearRecordingTurn,
  finalizeRecordingTurn,
  getOkiVoiceSession,
  resetOkiVoiceSession,
  upsertRecordingTurn,
} from "@/lib/oki-voice-session";

const BANNED = /zernio|elevenlabs|openai|whisper|lovable|supabase|chatgpt|\bAPI\b|\bИИ\b|\bAI\b|[—–]/i;

describe("список голосов OKI", () => {
  it("дефолт - Adam, первый в списке", () => {
    expect(OKI_DEFAULT_VOICE_ID).toBe(OKI_VOICE_ID_ADAM);
    expect(OKI_VOICES[0]!.id).toBe(OKI_VOICE_ID_ADAM);
    expect(OKI_VOICES).toHaveLength(6);
    expect(OKI_VOICES.some((v) => v.gender === "male")).toBe(true);
    expect(OKI_VOICES.some((v) => v.gender === "female")).toBe(true);
    expect(new Set(OKI_VOICES.map((v) => v.id)).size).toBe(6);
  });

  it("отбрасывает чужие идентификаторы", () => {
    expect(isAllowedOkiVoiceId("not-a-voice")).toBe(false);
    expect(resolveOkiVoiceId("")).toBe(OKI_DEFAULT_VOICE_ID);
    expect(resolveOkiVoiceId("sk_secret")).toBe(OKI_DEFAULT_VOICE_ID);
    expect(resolveOkiVoiceId(OKI_VOICES[1]!.id)).toBe(OKI_VOICES[1]!.id);
    expect(parseSettingsVoiceId({ okiVoiceId: OKI_VOICES[2]!.id })).toBe(OKI_VOICES[2]!.id);
    expect(parseSettingsVoiceId({ okiVoiceId: "nope" })).toBe(OKI_DEFAULT_VOICE_ID);
    expect(mergeSettingsVoiceId({ theme: "dark" }, OKI_VOICES[3]!.id)).toEqual({
      theme: "dark",
      okiVoiceId: OKI_VOICES[3]!.id,
    });
  });

  it("имена голосов нейтральные, без сторонних сервисов и длинного тире", () => {
    const texts = OKI_VOICES.flatMap((v) => [v.name.ru, v.name.en, v.hint.ru, v.hint.en]);
    for (const s of texts) {
      expect(s).not.toMatch(BANNED);
      expect(s.length).toBeGreaterThan(2);
    }
  });
});

describe("расшифровка разговора", () => {
  it("показывает «Записываю…», затем подменяет распознанным текстом", () => {
    resetOkiVoiceSession();
    applyOkiVoicePreview({ open: true, state: "listening", turns: [] });
    upsertRecordingTurn();
    expect(getOkiVoiceSession().turns.some((t) => t.recording)).toBe(true);
    finalizeRecordingTurn("Привет, это проверка");
    const turns = getOkiVoiceSession().turns;
    expect(turns).toHaveLength(1);
    expect(turns[0]?.role).toBe("user");
    expect(turns[0]?.text).toBe("Привет, это проверка");
    expect(turns[0]?.recording).toBeFalsy();
    upsertRecordingTurn();
    clearRecordingTurn();
    expect(getOkiVoiceSession().turns.some((t) => t.recording)).toBe(false);
    appendOkiTurn("Начни с Цеха");
    expect(getOkiVoiceSession().turns.at(-1)).toMatchObject({ role: "oki", text: "Начни с Цеха" });
    resetOkiVoiceSession();
  });
});

describe("тексты панели голоса", () => {
  it("на «ты», короткое тире, без сторонних сервисов", () => {
    for (const dict of [ru.okiVoice, en.okiVoice]) {
      for (const v of Object.values(dict)) {
        expect(v).not.toMatch(BANNED);
        if (/[а-яё]/i.test(v)) {
          expect(v).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
        }
      }
    }
  });

  it("в истории 1.260 нет сторонних сервисов", () => {
    const latest = CHANGELOG.find((e) => e.version === "1.260");
    expect(latest).toBeTruthy();
    const lines = [...(latest?.bullets.ru ?? []), ...(latest?.bullets.en ?? [])].join(" ");
    expect(lines).not.toMatch(/elevenlabs|zernio|openai|whisper|\bAPI\b|\bИИ\b|\bAI\b/i);
    expect(lines).not.toMatch(/[—–]/);
  });
});
