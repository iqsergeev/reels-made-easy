import { afterEach, describe, expect, it, vi } from "vitest";
import { SMART_FAST, SMART_FLAGSHIP, resolveGatewayCall, smartRoute } from "@/lib/ai-models";
import { stripJsonFence } from "@/lib/cabinet-help.server";
import { okiTextMode } from "@/lib/oki-text-mode.server";

afterEach(() => vi.unstubAllEnvs());

function config(provider?: string, xai?: string, gateway?: string, openai?: string) {
  vi.stubEnv("AI_PROVIDER", provider);
  vi.stubEnv("OKI_XAI_API_KEY", xai);
  vi.stubEnv("LOVABLE_API_KEY", gateway);
  vi.stubEnv("OPENAI_API_KEY", openai);
}

describe("настроенный сервером режим текста OKI", () => {
  it("показывает OpenAI Smart при наличии OPENAI_API_KEY, даже если для остального сайта включён xAI", () => {
    config(undefined, "synthetic-grok", undefined, "synthetic-openai");
    expect(okiTextMode()).toBe("openai-smart");
    config("xai", "synthetic-grok", "synthetic-gateway", "synthetic-openai");
    expect(okiTextMode()).toBe("openai-smart");
    config(undefined, undefined, undefined, "synthetic-openai");
    expect(okiTextMode()).toBe("openai-smart");
  });

  it("показывает Grok, когда используется xAI, даже если настроен второй шлюз", () => {
    config(undefined, "synthetic-grok", "synthetic-gateway");
    expect(okiTextMode()).toBe("grok");
    config("xai", "synthetic-grok", undefined);
    expect(okiTextMode()).toBe("grok");
  });

  it("показывает только OpenAI Smart для настроенного выбранного шлюза", () => {
    config("lovable", "synthetic-grok", "synthetic-gateway");
    expect(okiTextMode()).toBe("openai-smart");
    config("xai", undefined, "synthetic-gateway");
    expect(okiTextMode()).toBe("openai-smart");
    config(undefined, undefined, "synthetic-gateway");
    expect(okiTextMode()).toBe("openai-smart");
  });

  it("не объявляет доступным явно выбранный шлюз без его ключа", () => {
    config("lovable", "synthetic-grok", " ");
    expect(okiTextMode()).toBe("unavailable");
    config();
    expect(okiTextMode()).toBe("unavailable");
  });

  it("короткие реплики идут на быструю модель, сценарии и длинные запросы на флагман", () => {
    expect(smartRoute("привет")).toBe("fast");
    expect(smartRoute("как загрузить подложки?")).toBe("fast");
    expect(smartRoute("напиши сценарий рилса про кофе")).toBe("flagship");
    expect(smartRoute("подбери хуки")).toBe("flagship");
    expect(smartRoute("а".repeat(120))).toBe("flagship");
    expect(smartRoute("привет", { casual: true })).toBe("fast");
  });

  it("игнорирует сохранённые Gemini и произвольные ID даже при прямом запросе", () => {
    expect(resolveGatewayCall("gemini-3.8-flash", "привет")).toEqual(SMART_FAST);
    expect(resolveGatewayCall("gemini-3.1-pro", "напиши сценарий")).toEqual(SMART_FLAGSHIP);
    expect(resolveGatewayCall("grok-4.7", "привет")).toEqual(SMART_FAST);
    expect(resolveGatewayCall("smart", "напиши сценарий")).toEqual(SMART_FLAGSHIP);
  });

  it("снимает JSON-обёртку", () => {
    expect(stripJsonFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripJsonFence('{"a":1}')).toBe('{"a":1}');
  });
});
