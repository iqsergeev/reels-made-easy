import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveGatewayCall, SMART_FAST, SMART_FLAGSHIP } from "@/lib/ai-models";
import { callAiModelText } from "@/lib/ai-model-call.server";
import { answerHelp } from "@/lib/cabinet-help.functions";
import type { OkiTextChatMode } from "@/lib/ai-models";

const stubs = vi.hoisted(() => ({
  mode: vi.fn<() => OkiTextChatMode>(),
  useXai: vi.fn<() => boolean>(),
  xai: vi.fn(),
  gatewayResponses: vi.fn(),
  gatewayChat: vi.fn(),
  access: vi.fn(),
}));

vi.mock("@/lib/ai-client.server", () => ({
  useXai: stubs.useXai,
  xaiChatText: stubs.xai,
}));
vi.mock("@lovable.dev/ai-gateway", () => ({
  generateResponse: stubs.gatewayResponses,
  generateChatCompletion: stubs.gatewayChat,
}));
vi.mock("@/lib/oki-text-mode.server", () => ({ okiTextMode: stubs.mode }));
vi.mock("@/lib/oki-gate.server", () => ({ checkOkiAccess: stubs.access }));

beforeEach(() => {
  vi.resetAllMocks();
  stubs.useXai.mockReturnValue(false);
  stubs.gatewayResponses.mockResolvedValue({ output_text: "тест" });
  stubs.xai.mockResolvedValue("тест");
});

describe("фактический маршрут текста OKI", () => {
  it("недоступный маршрут блокирует ответ до обращения к модели", async () => {
    stubs.access.mockResolvedValue(null);
    stubs.mode.mockReturnValue("unavailable");
    const result = await answerHelp(
      { question: "Напиши сценарий", context: { section: "chat" }, model: "gemini-3.1-pro" },
      "synthetic-user",
    );
    expect(result).toMatchObject({ ok: false, blocked: "not_configured" });
    expect(stubs.gatewayResponses).not.toHaveBeenCalled();
    expect(stubs.gatewayChat).not.toHaveBeenCalled();
    expect(stubs.xai).not.toHaveBeenCalled();
  });

  it("аварийный ответ про продукт не звонит ни одной модели даже при недоступном маршруте", async () => {
    stubs.access.mockResolvedValue("not_configured");
    stubs.mode.mockReturnValue("unavailable");
    const question = "Предложи хуки для видео Reels прямо в чате.\nЧто продаю: Курс по керамике\nКому: начинающим мастерам";
    const result = await answerHelp({ question, context: { section: "chat" } }, "synthetic-user", "draft-1");
    expect(result).toMatchObject({ ok: true, intent: "help", answer: { kind: "text", text: expect.stringContaining("Черновые хуки (без разбора аккаунта)") } });
    if (!result.ok || result.answer.kind !== "text") throw new Error("expected local draft");
    expect(result.answer.text.split("\n")).toHaveLength(4);
    expect(result.answer.text).toContain("Курс по керамике");
    expect(result.answer.text).toContain("начинающим мастерам");
    expect(result.answer).not.toHaveProperty("billing");
    expect(stubs.access).not.toHaveBeenCalled();
    expect(stubs.mode).not.toHaveBeenCalled();
    expect(stubs.xai).not.toHaveBeenCalled();
    expect(stubs.gatewayResponses).not.toHaveBeenCalled();
    expect(stubs.gatewayChat).not.toHaveBeenCalled();
  });

  it("на шлюзе старый Gemini не меняет ни API, ни выбранную OpenAI-модель", async () => {
    for (const [question, route] of [
      ["Привет", SMART_FAST],
      ["Напиши сценарий", SMART_FLAGSHIP],
    ] as const) {
      await callAiModelText({
        call: resolveGatewayCall("gemini-3.1-pro", question),
        instructions: "тест",
        input: question,
      });
      expect(stubs.gatewayResponses).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: route.model }),
        undefined,
      );
    }
    expect(stubs.gatewayChat).not.toHaveBeenCalled();
    expect(stubs.xai).not.toHaveBeenCalled();
  });

  it("при xAI оба текста идут только в настроенный Grok, без подмены его модели", async () => {
    stubs.useXai.mockReturnValue(true);
    for (const question of ["Привет", "Напиши сценарий"]) {
      await callAiModelText({
        call: resolveGatewayCall("gemini-3.8-flash", question),
        instructions: "тест",
        input: question,
      });
      expect(stubs.xai.mock.lastCall?.[0]).not.toHaveProperty("model");
    }
    expect(stubs.xai).toHaveBeenCalledTimes(2);
    expect(stubs.gatewayResponses).not.toHaveBeenCalled();
    expect(stubs.gatewayChat).not.toHaveBeenCalled();
  });
});
