import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectOkiAction, parseOkiActChoice, okiActSelfText, okiActPerformText, OKI_ACT_QUESTION_RU } from "@/lib/oki-act";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CHANGELOG } from "@/lib/changelog";

describe("parseOkiActChoice", () => {
  it("принимает кнопки и голосовые формулировки", () => {
    expect(parseOkiActChoice("Сделаю сам")).toBe("self");
    expect(parseOkiActChoice("сам")).toBe("self");
    expect(parseOkiActChoice("Сделай ты")).toBe("oki");
    expect(parseOkiActChoice("сделай за меня")).toBe("oki");
    expect(parseOkiActChoice("I'll do it")).toBe("self");
    expect(parseOkiActChoice("You do it")).toBe("oki");
    expect(parseOkiActChoice("Привет")).toBeNull();
  });
});

describe("detectOkiAction", () => {
  it("ловит просьбу сделать, но не вопрос «что первым»", () => {
    expect(detectOkiAction("Напиши мне хуки")).toBe("hooks");
    expect(detectOkiAction("Собери ролики из подложек")).toBe("collect");
    expect(detectOkiAction("Опубликуй ролики")).toBe("publish");
    expect(detectOkiAction("Пройди за меня распаковку")).toBe("unpack");
    expect(detectOkiAction("Привет, OKI, что мне сделать первым?")).toBeNull();
    expect(detectOkiAction("Как загрузить подложки?")).toBeNull();
  });
});

describe("тексты шагов", () => {
  it("на «ты», короткое тире, без сторонних сервисов", () => {
    const banned = /zernio|elevenlabs|openai|whisper|lovable|supabase|chatgpt|\bAPI\b|\bИИ\b|\bAI\b|[—–]/i;
    for (const kind of ["hooks", "collect", "publish", "unpack", "generic"] as const) {
      for (const lang of ["ru", "en"] as const) {
        const self = okiActSelfText(kind, lang);
        const oki = okiActPerformText(kind, lang);
        expect(self).not.toMatch(banned);
        expect(oki).not.toMatch(banned);
        if (lang === "ru") {
          expect(self).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
          expect(oki).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
        }
      }
    }
    expect(OKI_ACT_QUESTION_RU).toBe("Хочешь сделать сам, или сделать мне?");
    expect(ru.okiAct.self).toBe("Сделаю сам");
    expect(ru.okiAct.oki).toBe("Сделай ты");
    expect(ru.settings.okiActWithoutAsking).toBe("Делать без спроса");
    expect(en.settings.okiActWithoutAsking).toBe("Act without asking");
    for (const v of Object.values(ru.okiAct)) {
      expect(v).not.toMatch(/[—–]/);
    }
  });
});

describe("история и миграция", () => {
  it("в кабинете есть запись 1.259 без сторонних сервисов", () => {
    const latest = CHANGELOG.find((e) => e.version === "1.259");
    expect(latest).toBeTruthy();
    const lines = [...(latest?.bullets.ru ?? []), ...(latest?.bullets.en ?? [])].join(" ");
    expect(lines).not.toMatch(/elevenlabs|zernio|openai|whisper|\bAPI\b|\bИИ\b|\bAI\b/i);
  });

  it("миграция добавляет колонку и функцию без доступа authenticated к прямому update", () => {
    const sql = readFileSync("drizzle/migrations/0066_oki_act_without_asking.sql", "utf8");
    expect(sql).toContain("oki_act_without_asking");
    expect(sql).toContain("NOT NULL DEFAULT false");
    expect(sql).toContain("set_profile_oki_act_without_asking");
    expect(sql).toContain("GRANT EXECUTE");
  });
});
