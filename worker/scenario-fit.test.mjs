import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { readFontMetrics, textWidth } from "./font-metrics.mjs";
import { scenarioBlocksPlacement, scenarioPlacement } from "./overlay.mjs";
import { FRAME_WIDTH, estimateTextWidth, layoutScenarioPreview, scenarioColumn, scenarioHardWidthLimit, scenarioTextWidthLimit, wrapByWidth } from "./scenario-layout.mjs";

const FONT = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf";
const PARAGRAPHS = [
  "Подруга посмотрела мои рилс и спросила: «Тебе уже всё равно?» Я молча закрыл ноутбук.",
  "Каждое утро я открывал заметки и думал, что мне публиковать, чтобы не было стыдно перед подписчиками.",
  "А потом СВЕРХПРОФЕССИОНАЛЬНЫЙ разбор показал, что дело совсем не в контенте.",
];

test("wrapByWidth keeps words whole and never goes past the width", () => {
  const m = (t) => estimateTextWidth(t, 44);
  const { lines, overflow } = wrapByWidth(PARAGRAPHS[0], scenarioTextWidthLimit(), m);
  expect(overflow).toBe(false);
  expect(lines.join(" ")).toBe(PARAGRAPHS[0]);
  for (const line of lines) expect(m(line)).toBeLessThanOrEqual(scenarioTextWidthLimit());
});

test("a word wider than the column shrinks the size instead of being cut", () => {
  const word = "ПРЕВЫСОКОМНОГОРАССМОТРИТЕЛЬСТВУЮЩИЙ";
  const p = layoutScenarioPreview([`Слово ${word} тут`, "Б.", "В."]);
  expect(p.fontsize).toBeLessThan(44);
  expect(p.blocks[0].lines).toContain(word);
  const { left } = scenarioColumn();
  for (const b of p.blocks) {
    expect(b.x).toBeGreaterThanOrEqual(left);
    expect(b.x + b.w).toBeLessThanOrEqual(FRAME_WIDTH - left);
  }
});

test("preview: three paragraphs - no ellipsis, all words kept", () => {
  const p = layoutScenarioPreview(PARAGRAPHS);
  p.blocks.forEach((b, i) => expect(b.lines.join(" ")).toBe(PARAGRAPHS[i]));
  expect(p.blocks.flatMap((b) => b.lines).some((l) => l.includes("…"))).toBe(false);
});

test.skipIf(!existsSync(FONT))("worker with real font metrics: every line fits inside the plate and the frame", async () => {
  const metrics = await readFontMetrics(FONT);
  expect(metrics.advance).toBeTypeOf("function");
  const placed = scenarioBlocksPlacement(PARAGRAPHS, metrics);
  const limit = scenarioTextWidthLimit();
  placed.blocks.forEach((b, i) => {
    expect(b.lines.join(" ")).toBe(PARAGRAPHS[i]);
    for (const line of b.lines) {
      const w = textWidth(metrics, line, placed.fontsize);
      // Обычная строка - в колонке; одно длинное слово может расширить плашку, но не за край кадра.
      expect(w).toBeLessThanOrEqual(line.includes(" ") ? limit : scenarioHardWidthLimit());
      expect(scenarioColumn().left * 2 + w).toBeLessThan(FRAME_WIDTH);
    }
  });
  const single = scenarioPlacement(PARAGRAPHS.join(" "), { metrics });
  for (const line of single.lines) expect(textWidth(metrics, line, single.fontsize)).toBeLessThanOrEqual(scenarioHardWidthLimit());
});
