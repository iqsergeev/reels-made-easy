import { describe, expect, it } from "vitest";
import { AI_MODELS, SMART_FAST, SMART_FLAGSHIP, normalizeAiModelChoice, resolveGatewayCall, smartRoute } from "@/lib/ai-models";
import { stripJsonFence } from "@/lib/cabinet-help.server";

describe("выбор модели ИИ в «Чате»", () => {
  it("живые только модели, которые есть в шлюзе: Gemini 3.8 Flash и Gemini 3.1 Pro", () => {
    const live = AI_MODELS.filter((m) => m.gateway).map((m) => m.id);
    expect(live).toEqual(["gemini-3.8-flash", "gemini-3.1-pro"]);
  });

  it("«Скоро» и неизвестные значения превращаются в «Смарт-режим»", () => {
    expect(normalizeAiModelChoice("grok-4.7")).toBe("smart");
    expect(normalizeAiModelChoice("claude-opus-5.5")).toBe("smart");
    expect(normalizeAiModelChoice("<script>")).toBe("smart");
    expect(normalizeAiModelChoice(undefined)).toBe("smart");
    expect(normalizeAiModelChoice("gemini-3.8-flash")).toBe("gemini-3.8-flash");
  });

  it("смарт-режим: короткие реплики - быстрая модель, сценарии и длинные - флагман", () => {
    expect(smartRoute("привет")).toBe("fast");
    expect(smartRoute("как загрузить подложки?")).toBe("fast");
    expect(smartRoute("напиши сценарий рилса про кофе")).toBe("flagship");
    expect(smartRoute("подбери хуки")).toBe("flagship");
    expect(smartRoute("а".repeat(120))).toBe("flagship");
    expect(smartRoute("привет", { casual: true })).toBe("fast");
  });

  it("выбранная живая модель используется как есть, иначе маршрутизация смарт-режима", () => {
    expect(resolveGatewayCall("gemini-3.8-flash", "напиши сценарий")).toEqual({ surface: "chat", model: "google/gemini-3.8-flash" });
    expect(resolveGatewayCall("grok-4.7", "привет")).toEqual(SMART_FAST);
    expect(resolveGatewayCall("smart", "напиши сценарий")).toEqual(SMART_FLAGSHIP);
  });

  it("снимает ```json обёртку", () => {
    expect(stripJsonFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripJsonFence('{"a":1}')).toBe('{"a":1}');
  });
});
