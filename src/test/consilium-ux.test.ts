import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { shouldRunChatModelChoice } from "@/lib/chat-model-choice";
import { shouldRunChatModelChoice as shouldRunFromFunctions } from "@/lib/cabinet-help.functions";
import { __setConsiliumFetch, runConsilium, runSingleModel } from "@/lib/consilium.server";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("shouldRunChatModelChoice", () => {
  it("короткие осмысленные запросы идут в выбранный режим", () => {
    for (const q of ["что делаем?", "напиши хук", "дай идеи", "Написать сценарий", "с чего начнём?"]) {
      expect(shouldRunChatModelChoice(q, "consilium"), q).toBe(true);
      expect(shouldRunChatModelChoice(q, "grok-4.7"), q).toBe(true);
    }
  });
  it("приветствия, подтверждения и огрызки пропускаются", () => {
    for (const q of ["привет", "Спасибо!", "ок", "да", "hello", "thanks", "кто ты такой?", "ага", "ну"]) {
      expect(shouldRunChatModelChoice(q, "consilium"), q).toBe(false);
    }
  });
  it("«Своя нейросеть» - всегда обычный ответ", () => {
    expect(shouldRunChatModelChoice("Написать сценарий про продажи", "own")).toBe(false);
  });
  it("сервер использует ту же функцию", () => {
    expect(shouldRunFromFunctions).toBe(shouldRunChatModelChoice);
    const help = src("lib/cabinet-help.functions.ts");
    expect(help).not.toContain("q.length < 12");
    expect(help.match(/shouldRunChatModelChoice\(q, choice\)|shouldRunChatModelChoice\(data\.question, choice\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Консилиум только с платной подпиской от 1 690 ₽", () => {
  const help = src("lib/cabinet-help.functions.ts");
  it("сервер не запускает Консилиум без активной платной подписки", () => {
    expect(help).toContain('if (choice === "consilium" && !(await consiliumSubscriptionAllowed(userId))) return res;');
    expect(help).toContain("export async function consiliumSubscriptionAllowed");
    // loadNeuralPaid: владелец или активная подписка
    expect(help).toMatch(/consiliumSubscriptionAllowed[\s\S]{0,120}return loadNeuralPaid\(userId\)/);
  });
  it("сырой черновик не стримится, когда работает Консилиум или флагман", () => {
    expect(help).toContain("const draftDelta = onDelta && (await suppressDraftStream(data, userId)) ? undefined : onDelta;");
  });
  it("интерфейс: без подписки пометка и переход к оформлению подписки", () => {
    const picker = src("components/cabinet/ChatModelPicker.tsx");
    expect(picker).toContain("chat-mode-consilium-locked");
    expect(picker).toContain("onOpenSubscription?.()");
    expect(picker).toContain('consiliumAllowed ? "consilium" : "own"');
    expect(src("lib/cabinet-i18n/ru.ts")).toContain('consiliumLocked: "В подписке за 1 690 ₽"');
    expect(src("lib/cabinet-i18n/en.ts")).toContain('consiliumLocked: "Included in 1,690 ₽ plan"');
    const chat = src("components/cabinet/AssistantChat.tsx");
    expect(chat).toContain('const consiliumAllowed = plan === "active" || admin;');
    expect(chat).toContain("A.workingConsilium");
    expect(chat).toContain("A.workingModel");
  });
  it("описание платной подписки за 1 690 ₽ включает Консилиум", () => {
    expect(src("lib/cabinet-i18n/ru.ts")).toContain("Консилиум 4 флагманских нейросетей в чате OKI");
    expect(src("lib/cabinet-i18n/en.ts")).toContain("Consilium of 4 flagship neural networks in the OKI chat");
    expect(src("components/cabinet/OkiChatSubscriptionCard.tsx")).toContain("Консилиум 4 флагманских нейросетей в чате OKI");
  });
});

type Captured = { url: string; body: string };
function fakeFetch(captured: Captured[], reply: string): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    captured.push({ url: String(url), body: String(init?.body ?? "") });
    const u = String(url);
    const payload = u.includes("anthropic")
      ? { content: [{ type: "text", text: reply }], usage: { input_tokens: 10, output_tokens: 10 } }
      : u.includes("gemini")
        ? { choices: [{ message: { content: reply } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }
        : { output: [{ type: "message", content: [{ type: "output_text", text: reply }] }], usage: { input_tokens: 10, output_tokens: 10 } };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("память профиля в Консилиуме", () => {
  const prevKey = process.env["KIE_API_KEY"];
  afterEach(() => {
    __setConsiliumFetch(null);
    if (prevKey === undefined) delete process.env["KIE_API_KEY"];
    else process.env["KIE_API_KEY"] = prevKey;
  });

  it("runConsilium передаёт memoryContext участникам и редактору и не держит формат сухого черновика", async () => {
    process.env["KIE_API_KEY"] = "test-key";
    const captured: Captured[] = [];
    __setConsiliumFetch(fakeFetch(captured, "1. Тема про ипотеку - хук"));
    const out = await runConsilium({
      question: "что делаем?",
      draft: "Про что пишем?",
      lang: "ru",
      memoryContext: "Ниша: ипотека и новостройки. Аккаунт: @demo",
    });
    expect(out.applied).toBe(true);
    expect(captured.length).toBe(4);
    for (const c of captured) expect(c.body).toContain("ипотека и новостройки");
    const editor = captured[captured.length - 1]!;
    expect(editor.body).not.toContain("Сохрани формат и тип ответа черновика");
    expect(editor.body).toContain("свободно перепиши и усиль ответ");
    expect(editor.body).toContain("ОБЩИЕ ЗАПРОСЫ И ПРОФИЛЬ");
  });

  it("runSingleModel передаёт memoryContext", async () => {
    process.env["KIE_API_KEY"] = "test-key";
    const captured: Captured[] = [];
    __setConsiliumFetch(fakeFetch(captured, "Ответ модели"));
    const out = await runSingleModel("claude-opus-5-6", {
      question: "дай идеи",
      draft: "Про что пишем?",
      lang: "ru",
      memoryContext: "Ниша: детский психолог",
    });
    expect(out.applied).toBe(true);
    expect(captured[0]!.body).toContain("детский психолог");
  });
});
