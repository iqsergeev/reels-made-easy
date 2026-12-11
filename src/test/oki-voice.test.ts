import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allowDailyVoiceUse,
  capVoiceReply,
  createSpeechAudioCache,
  firstReadySentence,
  parseAutoplay,
  speakChunks,
  spokenText,
  OKI_STT_DAILY_CALL_CAP,
  OKI_TTS_DAILY_CHAR_CAP,
  OKI_VOICE_ID,
} from "@/lib/oki-voice";
import { isOkiVoiceConfigured } from "@/lib/oki-voice.server";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CHANGELOG } from "@/lib/changelog";

describe("spokenText", () => {
  it("убирает ссылки кабинета и лишнюю разметку", () => {
    expect(spokenText("Ролики собираются в [Цехе](cabinet:studio).")).toBe("Ролики собираются в Цехе.");
    expect(spokenText("  **Привет**  ")).toBe("Привет");
    expect(spokenText("")).toBe("");
  });
});

describe("parseAutoplay", () => {
  it("включается только на явный флаг", () => {
    expect(parseAutoplay("1")).toBe(true);
    expect(parseAutoplay("true")).toBe(true);
    expect(parseAutoplay("0")).toBe(false);
    expect(parseAutoplay(null)).toBe(false);
  });
});

describe("голос OKI - тексты и лимиты", () => {
  it("голос задан, суточный лимит разумный", () => {
    expect(OKI_VOICE_ID.length).toBeGreaterThan(8);
    expect(OKI_TTS_DAILY_CHAR_CAP).toBe(4000);
    expect(OKI_STT_DAILY_CALL_CAP).toBe(40);
  });

  it("клиентские тексты на «ты», короткое тире, без сторонних сервисов", () => {
    const banned = /zernio|elevenlabs|openai|whisper|lovable|supabase|chatgpt|\bAPI\b|\bИИ\b|\bAI\b|[—–]/i;
    for (const dict of [ru.okiVoice, en.okiVoice]) {
      for (const v of Object.values(dict)) {
        expect(v).not.toMatch(banned);
        if (/[а-яё]/i.test(v)) {
          expect(v).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
        }
      }
    }
  });

  it("в истории обновлений нет сторонних сервисов", () => {
    const latest = CHANGELOG[0];
    expect(CHANGELOG.some((e) => e.version === "1.257")).toBe(true);
    const lines = [...(latest?.bullets.ru ?? []), ...(latest?.bullets.en ?? [])].join(" ");
    expect(lines).not.toMatch(/elevenlabs|zernio|openai|whisper|\bAPI\b|\bИИ\b|\bAI\b/i);
  });
});

describe("миграция 0065", () => {
  it("создаёт таблицу учёта только для сервера", () => {
    const sql = readFileSync("drizzle/migrations/0065_oki_voice_usage.sql", "utf8");
    expect(sql).toContain("oki_voice_usage");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL");
    expect(sql).toContain("service_role");
  });
});

describe("isOkiVoiceConfigured", () => {
  it("читает ключ из окружения воркера, если process.env его не видит", () => {
    const prev = process.env["ELEVENLABS_API_KEY"];
    const bag = globalThis as { __env__?: Record<string, unknown> };
    const prevEnv = bag.__env__;
    delete process.env["ELEVENLABS_API_KEY"];
    try {
      bag.__env__ = { ELEVENLABS_API_KEY: `sk_${"x".repeat(20)}` };
      expect(isOkiVoiceConfigured()).toBe(true);
      bag.__env__ = {};
      expect(isOkiVoiceConfigured()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env["ELEVENLABS_API_KEY"];
      else process.env["ELEVENLABS_API_KEY"] = prev;
      if (prevEnv === undefined) delete bag.__env__;
      else bag.__env__ = prevEnv;
    }
  });
});

describe("isOkiVoiceConfigured - обёртка ключа", () => {
  function withKey(value: string | undefined, fn: () => void) {
    const prev = process.env["ELEVENLABS_API_KEY"];
    const bag = globalThis as { __env__?: Record<string, unknown> };
    const prevEnv = bag.__env__;
    delete process.env["ELEVENLABS_API_KEY"];
    delete bag.__env__;
    try {
      if (value === undefined) delete process.env["ELEVENLABS_API_KEY"];
      else process.env["ELEVENLABS_API_KEY"] = value;
      fn();
    } finally {
      if (prev === undefined) delete process.env["ELEVENLABS_API_KEY"];
      else process.env["ELEVENLABS_API_KEY"] = prev;
      if (prevEnv === undefined) delete bag.__env__;
      else bag.__env__ = prevEnv;
    }
  }

  it("принимает ключ в кавычках или с подписью xi-api-key", () => {
    const raw = `sk_${"x".repeat(20)}`;
    withKey(`"${raw}"`, () => expect(isOkiVoiceConfigured()).toBe(true));
    withKey(`xi-api-key: ${raw}`, () => expect(isOkiVoiceConfigured()).toBe(true));
  });

  it("отклоняет значение без нужного префикса", () => {
    withKey("x".repeat(40), () => expect(isOkiVoiceConfigured()).toBe(false));
  });
});

describe("speakChunks и первая фраза", () => {
  it("первым куском отдаёт первое предложение", () => {
    const chunks = speakChunks("Привет! Открой Цех и загрузи подложку. Потом нажми Собрать.");
    expect(chunks[0]).toBe("Привет!");
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(" ")).toContain("Открой Цех");
  });

  it("firstReadySentence ждёт законченную фразу", () => {
    expect(firstReadySentence("Привет")).toBeNull();
    expect(firstReadySentence("Привет! Дальше ещё пишем")).toBe("Привет!");
  });

  it("capVoiceReply обрезает по предложению и убирает ссылки для озвучки", () => {
    const long = "Первое предложение здесь. " + "Дальше очень длинный текст про кабинет. ".repeat(20);
    const capped = capVoiceReply(long, 80);
    expect(capped.length).toBeLessThanOrEqual(80);
    expect(capped.endsWith(".")).toBe(true);
  });
});

describe("allowDailyVoiceUse", () => {
  it("обычный пользователь упирается в суточный лимит", () => {
    expect(allowDailyVoiceUse({ admin: false, used: 0, add: 1100, cap: 4000 })).toBe("ok");
    expect(allowDailyVoiceUse({ admin: false, used: 3000, add: 1000, cap: 4000 })).toBe("ok");
    expect(allowDailyVoiceUse({ admin: false, used: 3000, add: 1001, cap: 4000 })).toBe("limit");
    expect(allowDailyVoiceUse({ admin: false, used: 40, add: 1, cap: 40 })).toBe("limit");
    expect(allowDailyVoiceUse({ admin: false, used: 39, add: 1, cap: 40 })).toBe("ok");
  });

  it("админ не ограничен персональной квотой, общий лимит здесь не снимается", () => {
    expect(allowDailyVoiceUse({ admin: true, used: 100_000, add: 2000, cap: 4000 })).toBe("ok");
    expect(allowDailyVoiceUse({ admin: true, used: 15, add: 1, cap: 15 })).toBe("ok");
  });

  it("повтор той же реплики не списывается даже если лимит уже исчерпан", () => {
    expect(allowDailyVoiceUse({ admin: false, used: 4000, add: 800, cap: 4000, alreadyCharged: true })).toBe("replay");
    expect(allowDailyVoiceUse({ admin: true, used: 0, add: 800, cap: 4000, alreadyCharged: true })).toBe("replay");
  });
});

describe("createSpeechAudioCache", () => {
  it("отдаёт ту же запись и вытесняет старые", () => {
    const cache = createSpeechAudioCache(2);
    const a = new ArrayBuffer(4);
    const b = new ArrayBuffer(8);
    const c = new ArrayBuffer(12);
    cache.set("привет", a);
    cache.set("ответ", b);
    expect(cache.get("привет")).toBe(a);
    cache.set("ещё", c);
    expect(cache.get("привет")).toBe(a);
    expect(cache.get("ответ")).toBeNull();
    expect(cache.get("ещё")).toBe(c);
    expect(cache.size()).toBe(2);
  });
});

describe("readVoiceAutoplay", () => {
  it("в голосовом разговоре без сохранённого выбора OKI говорит вслух, явное «0» уважается", async () => {
    const { readVoiceAutoplay } = await import("@/lib/oki-voice-client");
    const { OKI_VOICE_AUTOPLAY_KEY } = await import("@/lib/oki-voice");
    window.localStorage.removeItem(OKI_VOICE_AUTOPLAY_KEY);
    expect(readVoiceAutoplay()).toBe(true);
    window.localStorage.setItem(OKI_VOICE_AUTOPLAY_KEY, "0");
    expect(readVoiceAutoplay()).toBe(false);
    window.localStorage.setItem(OKI_VOICE_AUTOPLAY_KEY, "1");
    expect(readVoiceAutoplay()).toBe(true);
    window.localStorage.removeItem(OKI_VOICE_AUTOPLAY_KEY);
  });
});
