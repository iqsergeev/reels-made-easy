import { afterEach, describe, expect, it, vi } from "vitest";
import { HUMANIZER_SYSTEM_PROMPT_RU, humanizeRussianText } from "@/lib/text-humanizer.server";
import { voiceGuideRu } from "@/lib/cabinet-help.server";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("humanizeRussianText", () => {
  it("normalizes long dashes to short dash and keeps number ranges tight", () => {
    const input = "Контент-завод — это главный экран, а на сборку уходит 10–20 секунд.";
    expect(humanizeRussianText(input)).toBe(
      "Контент-завод - это главный экран, а на сборку уходит 10-20 секунд.",
    );
  });

  it("strips empty AI openers and capitalizes the real sentence", () => {
    const input =
      "Отличный вопрос! Важно отметить, что медиаплан обновляется сразу. Таким образом, расписание уже готово.";
    expect(humanizeRussianText(input)).toBe(
      "Медиаплан обновляется сразу. Расписание уже готово.",
    );
  });

  it("replaces bureaucratic clichés and calques with direct Russian", () => {
    const input =
      "На данный момент у тебя есть возможность осуществить выгрузку файла в автоматическом режиме за считанные секунды для того, чтобы выйти на новый уровень.";
    expect(humanizeRussianText(input)).toBe(
      "Сейчас ты можешь выгрузить файла автоматически за считанные секунды чтобы вырасти.",
    );
  });

  it("cleans «в считанные секунды», «в целях предотвращения», «данный функционал», «бесшовный»", () => {
    const input =
      "Данный функционал работает в считанные секунды в целях предотвращения ошибок и даёт бесшовный переход.";
    expect(humanizeRussianText(input)).toBe(
      "Эта функция работает за пару секунд чтобы избежать ошибок и даёт плавный переход.",
    );
  });

  it("preserves URLs, cabinet markdown links, code, paths, emails, @handles, numbers and markers", () => {
    const input = [
      "С радостью помогу! Открой [Медиаплан](cabinet:mediaplan) или https://xreels.one/docs?tab=1&v=2 — там видно тикет #104 и скорость 34,7 / 61.3.",
      "",
      "- Проверь маршрут /api/support/messages и файл src/lib/support.server.ts.",
      "- Напиши в @xReels_support_bot или на support@xreels.one.",
      '- Инлайн-код: `const dash = "—";` и маркер [[open:studio]].',
      "",
      "```ts",
      "// длинное тире внутри кода — не трогаем",
      "export const keep = \"Важно отметить, что код целый\";",
      "```",
    ].join("\n");

    const out = humanizeRussianText(input);

    expect(out).not.toContain("С радостью помогу");
    expect(out).toContain("[Медиаплан](cabinet:mediaplan)");
    expect(out).toContain("https://xreels.one/docs?tab=1&v=2");
    expect(out).toContain("тикет #104");
    expect(out).toContain("34,7 / 61.3");
    expect(out).toContain("/api/support/messages");
    expect(out).toContain("src/lib/support.server.ts");
    expect(out).toContain("@xReels_support_bot");
    expect(out).toContain("support@xreels.one");
    expect(out).toContain('`const dash = "—";`');
    expect(out).toContain("[[open:studio]]");
    expect(out).toContain("// длинное тире внутри кода — не трогаем");
    expect(out).toContain('export const keep = "Важно отметить, что код целый";');
    // Вне кода длинное тире заменено на короткое
    expect(out).toContain("https://xreels.one/docs?tab=1&v=2 - там видно тикет #104");
    // Структура списков и абзацев сохранена
    expect(out).toContain("\n- Проверь маршрут");
    expect(out).toContain("\n- Напиши в @xReels_support_bot");
  });

  it("removes invisible characters and normalizes ellipsis", () => {
    const input = "Привет\u200B,\u00A0давай проверим…....";
    expect(humanizeRussianText(input)).toBe("Привет, давай проверим...");
  });

  it("does not return empty string if reply consists only of an opener", () => {
    expect(humanizeRussianText("Отличный вопрос!")).toBe("Отличный вопрос!");
  });

  it("handles English text without corrupting it while normalizing dashes", () => {
    const input = "Check your Media Plan — posts go out in 10–15 minutes.";
    expect(humanizeRussianText(input)).toBe("Check your Media Plan - posts go out in 10-15 minutes.");
  });
});

describe("humanizer integration in OKI and Support", () => {
  it("includes HUMANIZER_SYSTEM_PROMPT_RU in OKI voiceGuideRu", () => {
    const guide = voiceGuideRu("3 ролика в библиотеке");
    expect(guide).toContain("Правила живой речи");
    expect(guide).toContain("короткое тире");
  });

  it("applies HUMANIZER_SYSTEM_PROMPT_RU and humanizeRussianText in OKI classifyHelp", async () => {
    const aiCallMod = await import("@/lib/ai-model-call.server");
    const spy = vi.spyOn(aiCallMod, "callAiModelText").mockResolvedValueOnce(
      JSON.stringify({
        intent: "help",
        day: null,
        period: null,
        answer:
          "Отличный вопрос! В современном мире данный функционал — это [Медиаплан](cabinet:mediaplan), где можно осуществить настройку за 2 минуты.",
      }),
    );

    const { classifyHelp } = await import("@/lib/cabinet-help.server");
    const res = await classifyHelp("Как настроить расписание?", { section: "chat" });

    expect(spy).toHaveBeenCalledTimes(1);
    const callArgs = spy.mock.calls[0]![0];
    expect(callArgs.instructions).toContain(HUMANIZER_SYSTEM_PROMPT_RU);
    expect(res.answer).toBe(
      "Эта функция - это [Медиаплан](cabinet:mediaplan), где можно настроить за 2 минуты.",
    );
  });

  it("applies HUMANIZER_SYSTEM_PROMPT_RU and humanizeRussianText in support generateSupportClassification", async () => {
    const openaiMod = await import("@/lib/openai-client.server");
    vi.spyOn(openaiMod, "openaiConfigured").mockReturnValue(true);
    const spy = vi.spyOn(openaiMod, "openaiResponsesText").mockResolvedValueOnce(
      JSON.stringify({
        kind: "bug",
        isObjectiveBug: true,
        severity: "medium",
        summary: "Ошибка выгрузки — тикет #104",
        reply:
          "С радостью помогу! Важно отметить, что тикет #104 передан команде — пиши также в @xReels_support_bot.",
      }),
    );

    const { generateSupportClassification } = await import("@/lib/support.server");
    const res = await generateSupportClassification({
      text: "Не выгружается видео",
      source: "cabinet",
      lang: "ru",
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const callArgs = spy.mock.calls[0]![0];
    expect(callArgs.instructions).toContain(HUMANIZER_SYSTEM_PROMPT_RU);
    expect(res.summary).toBe("Ошибка выгрузки - тикет #104");
    expect(res.reply).toBe("Тикет #104 передан команде - пиши также в @xReels_support_bot.");
    expect(res.reply).not.toContain("—");
    expect(res.reply).not.toContain("С радостью помогу");
  });
});
