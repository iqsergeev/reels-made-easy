import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classifyHelp } from "@/lib/cabinet-help.server";
import { __setXaiTestDeps } from "@/lib/ai-client.server";
import { __setOpenAiTestDeps } from "@/lib/openai-client.server";
import { planLimitReason } from "@/lib/plan-limit";
import { helpSubscriptionRequiredAnswer } from "@/lib/oki-reel-ideas";
import { DEMO_LIMIT_MESSAGE, needsPayment } from "@/lib/demo-limit";

const BRIEF = [
  "Сценарий: Видео с подложкой",
  "- О чём делаем ролик? Боль аудитории",
  "- Какую подложку возьмём? Загружу своё видео",
  "- Что добавить на видео? Хук + субтитры + музыка",
  "- Куда ведём зрителя в конце? Кодовое слово в комментарии",
].join("\n");

const answer = JSON.stringify({ intent: "help", day: null, period: null, answer: "Держи хук: «Ты снимаешь каждый день, а охватов нет»" });
let calls = 0;

beforeEach(() => {
  calls = 0;
  vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
  vi.stubEnv("OKI_XAI_API_KEY", "synthetic-xai-key");
  vi.stubEnv("AI_PROVIDER", "xai");
  // Демо-доступ: платной подписки нет.
  __setXaiTestDeps({
    paidCheck: async () => false,
    transport: async () => {
      calls++;
      return { status: 200, json: { choices: [{ message: { content: answer } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } };
    },
  });
  __setOpenAiTestDeps({
    transport: async () => {
      calls++;
      return { status: 200, json: { output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: answer }] }], usage: { input_tokens: 1, output_tokens: 1 } } };
    },
  });
});

afterEach(() => {
  __setOpenAiTestDeps({ transport: null });
  __setXaiTestDeps({ transport: null, paidCheck: null });
  vi.unstubAllEnvs();
});

describe("демо-доступ: сценарий «Видео с подложкой» в чате OKI", () => {
  it("отвечает демо-пользователю без платной подписки (раньше OkiNotPaidError -> карточка подписки)", async () => {
    const res = await classifyHelp(BRIEF, { section: "chat" } as never, null, null, "demo-user");
    expect(res.intent).toBe("help");
    expect(res.answer).toContain("хук");
    expect(calls).toBe(1);
  });

  it("ответ-заглушка «нужна подписка» классифицируется как plan - именно его видел Александр", () => {
    expect(planLimitReason(helpSubscriptionRequiredAnswer("ru").text)).toBe("plan");
  });

  it("лимит 5 подложек: < 5 пускает, >= 5 - карточка подписки с причиной demo", () => {
    expect(needsPayment({ active: false, usedVideos: 4 })).toBe(false);
    expect(needsPayment({ active: false, usedVideos: 5 })).toBe(true);
    expect(planLimitReason(DEMO_LIMIT_MESSAGE)).toBe("demo");
  });
});
