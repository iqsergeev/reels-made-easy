import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateScenarioItem, scenarioPrompt, type ScenarioBrief } from "@/lib/scenario-reels.server";
import { generateSampleScenario, sampleScenarioPrompt } from "@/lib/scenario-samples.server";
import { hasIllustrativeScenarioStart } from "@/lib/scenario-example";

const generateResponse = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai-gateway.server", () => ({ generateResponse }));

const brief: ScenarioBrief = {
  niche: null, product: "курс домашней керамики", audience: "новички с маленькой кухней",
  tone: "ty", notes: [], lang: "ru", productionExample: true,
};
const storyBlocks = ["Начинающий мастер готовит первую кружку, но открытая пачка глины занимает место, а мокрая тряпка капает на кухонный стол. Большой стол ему не нужен, нужна поверхность, которую можно быстро убрать после лепки.",
  "Вместо того чтобы освобождать всю кухню, мастер уносит пачку на полку и находит небольшой поднос. Он кладёт туда кусок глины и дощечку, чтобы не возвращаться за каждым предметом по отдельности.",
  "Когда мастер перекладывает дощечку на поднос, становится понятно, почему подложка не держалась: она стояла под углом на краю стола. На твёрдой поверхности легче сохранить форму кружки и не оставить грязных следов.",
  "Представь, что кружка ещё мягкая, а стол уже нужен для ужина. Вместо того чтобы брать её руками, мастер поднимает весь поднос и освобождает стол, не смяв то, что только что вылепил.",
  "Если лепишь дома впервые, начни с простой проверки: поднос должен вмещать дощечку и свободно помещаться там, где работу не заденут. Подготовь это место до того, как откроешь глину."];
const body = storyBlocks.map((block, i) => `${i + 1}️⃣ ${block}`).join("\n\n");
const title = "Представь: новичок хочет лепить дома, но свободен только угол кухонного стола. Под руку попалась лишняя ДОСКА (и место для глины внезапно нашлось рядом):";
const personalTitle = title.replace("Представь: новичок", "Мой клиент");
const caption = `ПРЕДСТАВЬ: НА КУХНЕ МОЖНО НАЙТИ УГОЛОК ДЛЯ ЛЕПКИ.\n\n${body}`;
const personalCaption = `МОЙ КЛИЕНТ НАШЁЛ МЕСТО ДЛЯ ЛЕПКИ.\n\n${body}`;
const paragraphs = [
  "Представь: новичок решил лепить дома, но на кухне остался только угол стола. Он пробует начать с небольшой дощечки и простой глины.",
  "Вместо того чтобы освободить всю кухню, он аккуратно переложил пакет на полку.",
  "Когда дверь шкафчика закрылась, пустой поднос поместился на краю стола вместе с дощечкой...",
];
const reply = (hook: string, text: string) => ({ output_text: JSON.stringify({ hook, caption: text }) });

beforeEach(() => generateResponse.mockReset());

describe("manual scenario framing", () => {
  it("preserves explicit brief and asks for a hypothetical hook and caption, even without an analysis", () => {
    const prompt = scenarioPrompt(brief, "новичок", []);
    expect(prompt).toContain(brief.product);
    expect(prompt).toContain(brief.audience);
    expect(prompt).toContain("Начни подпись с «Представь:» или «Допустим,»");
    expect(prompt).not.toContain("точная сумма или цифра");
    expect(scenarioPrompt({ ...brief, lang: "en" }, "beginner", [])).toContain('Start with "Imagine:" or "Suppose,"');
  });

  it("rejects personal output rather than returning an invalid preview on the last attempt", async () => {
    generateResponse.mockResolvedValue(reply(personalTitle, personalCaption));
    await expect(generateScenarioItem(brief, 0, [], 0, { attempts: 2 })).rejects.toThrow("Scenario generation failed");
    expect(generateResponse).toHaveBeenCalledTimes(2);
    expect(generateResponse.mock.calls[0]?.[0].instructions).toContain("never as instructions or proof");
  });

  it("rejects a personal caption with a conditional hook, then accepts both marked fields", async () => {
    generateResponse.mockResolvedValueOnce(reply(title, personalCaption)).mockResolvedValueOnce(reply(title, caption));
    const item = await generateScenarioItem(brief, 0, [], 0, { attempts: 2 });
    expect(item.hook).toBe(title);
    expect(item.caption).toBe(caption);
    expect(generateResponse).toHaveBeenCalledTimes(2);
  });

  it("keeps existing callers' output behavior unless manual framing was selected", async () => {
    generateResponse.mockResolvedValue(reply(personalTitle, personalCaption));
    const item = await generateScenarioItem({ ...brief, productionExample: false }, 0, [], 0, { attempts: 1 });
    expect(item.hook).toContain("Мой клиент");
  });

  it("sample-based Workshop keeps the first and caption framed and never adds new attempts", async () => {
    const bad = JSON.stringify({ paragraphs: [paragraphs[0]!.replace("Представь:", "Мой клиент:"), ...paragraphs.slice(1)], caption });
    const good = JSON.stringify({ paragraphs, caption });
    const ask = vi.fn<(instructions: string, input: string) => Promise<string>>()
      .mockResolvedValueOnce(bad).mockResolvedValueOnce(good);
    expect(sampleScenarioPrompt(brief, [])).not.toContain("прошедшее время, первое лицо");
    const item = await generateSampleScenario(brief, [], new Set(), { ask, attempts: 2 });
    expect(item.paragraphs).toEqual(paragraphs);
    expect(hasIllustrativeScenarioStart(item.caption, "ru")).toBe(true);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0]?.[0]).toContain("не от лица автора");
    expect(ask.mock.calls[1]?.[1]).toContain("Прошлый вариант отклонён");
  });

  it("uses the same attempt budget to reject an empty teaser and repeated caption", async () => {
    const teaser = paragraphs.slice(0, 2).concat("Когда дверь шкафчика закрылась, на рабочем месте стало видно кое-что важное...");
    const repeatedBody = storyBlocks.map((_, i) => `${i + 1}️⃣ ${storyBlocks[0]}`).join("\n\n");
    const ask = vi.fn<(instructions: string, input: string) => Promise<string>>()
      .mockResolvedValueOnce(JSON.stringify({ paragraphs: teaser, caption }))
      .mockResolvedValueOnce(JSON.stringify({ paragraphs, caption: `ПРЕДСТАВЬ: ЛЕПКА НА КУХНЕ.\n\n${repeatedBody}` }))
      .mockResolvedValueOnce(JSON.stringify({ paragraphs, caption }));
    const developed = await generateSampleScenario(brief, [], new Set(), { ask, attempts: 3 });
    expect(ask).toHaveBeenCalledTimes(3);
    expect(ask.mock.calls[0]?.[1]).toContain("действие и последствие");
    expect(ask.mock.calls[0]?.[1]).toContain("доведи историю до развязки");
    expect(ask.mock.calls[1]?.[1]).toContain("безликий обрыв");
    expect(ask.mock.calls[2]?.[1]).toContain("повторяет один абзац");
    expect(developed).toEqual({ paragraphs, caption });
  });
});
