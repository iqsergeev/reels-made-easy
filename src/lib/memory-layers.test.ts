import { describe, expect, it } from "vitest";
import { joinMemoryLayers, splitMemoryPortrait } from "./memory-portrait";
import { ensureHookTriple, hookReactionLine } from "./oki-hook-triple";

describe("слои памяти и тройка хуков", () => {
  it("старый портрет раскладывается по слоям и собирается обратно без потери строк", () => {
    const old = "1. Кто ты и что у тебя заходит\nРиелтор\nИстории, которые заходят:\n- Показ квартиры\n3. Голос\nКак ты говоришь: коротко";
    const layers = splitMemoryPortrait(old);
    expect(layers.facts).toMatch(/Риелтор/);
    expect(layers.stories).toMatch(/Показ квартиры/);
    expect(layers.voice).toMatch(/коротко/);
    const joined = joinMemoryLayers(layers);
    expect(joined).toMatch(/Факты о тебе/);
    expect(joined).toMatch(/Голос и тон/);
    expect(joined).toMatch(/Истории удачных роликов/);
  });

  it("хуки всегда приходят тройкой под разными углами", () => {
    const items = ensureHookTriple(["Один"], { facts: "Кофе", voice: "", stories: "" }, "ru");
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.angle)).toEqual(["pain", "myth", "story"]);
    expect(new Set(items.map((item) => item.text)).size).toBe(3);
    expect(hookReactionLine(items[0]!.text, "hit", "ru")).toMatch(/зашло/);
    expect(hookReactionLine(items[0]!.text, "hit", "ru")).not.toMatch(/[—–]/);
  });
});
