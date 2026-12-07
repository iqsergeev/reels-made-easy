import { describe, expect, it } from "vitest";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CHANGELOG } from "@/lib/changelog";

/** Клиент не должен видеть Zernio: всё выглядит нашей платформой (кроме подсказок админа в статистике). */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (typeof v === "function") {
    try {
      const r = (v as (...a: unknown[]) => unknown)("x", 1);
      if (typeof r === "string") out.push(r);
    } catch {
      /* пропускаем */
    }
  } else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}

describe("client text has no Zernio", () => {
  it("i18n outside admin hints and changelog", () => {
    for (const dict of [ru, en]) {
      const { stats, ...rest } = dict as unknown as Record<string, unknown> & {
        stats: Record<string, unknown>;
      };
      const { adminAnalytics: _a, adminInbox: _i, ...statsRest } = stats;
      // Исключение владельца: в разделе «Модули» (и его блоке в настройках) три сервиса названы по его просьбе.
      delete (rest as Record<string, unknown>)['modules'];
      expect(strings({ rest, statsRest }).filter((s) => /zernio/i.test(s))).toEqual([]);
    }
    expect(strings(CHANGELOG).filter((s) => /zernio/i.test(s))).toEqual([]);
  });

  it("changelog never names third-party software or hints at an external service", () => {
    const banned = [
      /zernio/i,
      /\bmeta\b/i,
      /openai|chatgpt|\bgpt|\bgrok\b|claude|anthropic|gemini|deepseek|llama|mistral/i,
      /lovable|supabase|\bvps\b|ffmpeg|whisper|elevenlabs|vercel|docker|cloudflare/i,
      /модел[ьиейя]|\bmodels?\b/i,
      /\bии\b|(?<![а-яё])ИИ(?![а-яё])|\bAI\b|нейросет|neural/u,
      /через\s+(сторонн\S*\s+)?сервис|сторонн|third[- ]party|external service|\bthe service\b/i,
      /\bAPI\b/,
    ];
    const lines = CHANGELOG.flatMap((e) => [...e.bullets.ru, ...e.bullets.en]);
    expect(lines.length).toBeGreaterThan(100);
    expect(lines.filter((l) => banned.some((re) => re.test(l)))).toEqual([]);
  });
});
