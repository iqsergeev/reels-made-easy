import { expect, test } from "vitest";
import { SCENARIO_MAX_LINES, SCENARIO_STYLE, buildVideoFilter, isScenarioAsset, scenarioPlacement } from "./overlay.mjs";
import { drawtextColors } from "./contrast.mjs";

const HOOK =
  "Клиентка 2 года платила маркетологу по 80 ТЫСЯЧ в месяц. Заявок не было ни одной (а когда попросила доступы к рекламе - выяснилось, что кабинета вообще не существует):";

test("scenario hook: fits the left column, sits below center, nothing cut", () => {
  const p = scenarioPlacement(HOOK);
  // 1.305: кегль подбирается по ширине (оценка 0.6 кегля на знак без метрик) - слова не режутся.
  expect(p.fontsize).toBeGreaterThanOrEqual(34);
  expect(typeof p.position).toBe("number");
  expect(p.position).toBeGreaterThan(960);
  expect(p.lines.length).toBeGreaterThanOrEqual(5);
  expect(p.lines.length).toBeLessThanOrEqual(8);
  expect(p.lines.join(" ")).toBe(HOOK);
  expect(p.align).toBe("left");
});

test("very long scenario hook steps the size down and stays within the line limit, nothing cut", () => {
  const long = `${HOOK} ${HOOK.slice(0, 60)}`;
  const p = scenarioPlacement(long);
  expect(p.fontsize).toBeLessThan(46);
  expect(p.lines.length).toBeLessThanOrEqual(SCENARIO_MAX_LINES);
  expect(p.lines.join(" ")).toBe(long.replace(/\s+/g, " ").trim());
});

test("scenario style: opaque white plate, dark text, white outline", () => {
  const c = drawtextColors(SCENARIO_STYLE);
  expect(c.boxcolor).toBe("white@1");
  expect(c.fontcolor).toBe("0x111111");
  expect(c.borderw).toBe(3);
  expect(c.bordercolor).toBe("white@1");
  const filter = buildVideoFilter({
    fontFile: "/f.ttf", hookTextFile: "/h.txt", hookLineFiles: ["/a.txt"], lines: ["a"], fontsize: 46, styles: { hook: SCENARIO_STYLE },
  });
  expect(filter).toMatch(/fontsize=46/);
  expect(filter).toMatch(/box=1/);
});

test("only assets marked by the site are scenario", () => {
  expect(isScenarioAsset({ hook_style: "scenario" })).toBe(true);
  expect(isScenarioAsset({})).toBe(false);
  expect(isScenarioAsset({ hook_style: "simple" })).toBe(false);
});
