import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { capVoiceReply, firstReadySentence, parseAutoplay, speakChunks, spokenText, OKI_TTS_DAILY_CHAR_CAP, OKI_VOICE_ID } from "@/lib/oki-voice";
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
    expect(OKI_TTS_DAILY_CHAR_CAP).toBeGreaterThan(200);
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
    expect(latest?.version).toBe("1.256");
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
