import { expect, it } from "vitest";
import { rankedHooks, winningAngles } from "@/lib/backing-performance";
import type { ReviewedTrendPattern } from "@/lib/offline-backing-hooks";

const now = Date.UTC(2026, 11, 17);
const day = 86400000;
const sample = (views: number, days = 4) => ({
  views,
  published_at: new Date(now - days * day).toISOString(),
  fetched_at: new Date(now).toISOString(),
  caption: "Проверь свою идею",
});
const trend: ReviewedTrendPattern = {
  id: "qa",
  provider: "open-editorial",
  lang: "ru",
  market: "GLOBAL",
  topic: "content",
  angle: "myth",
  observedAt: now - day,
  validUntil: now + day,
  rights: "commercial-patterns-approved",
  reviewId: "test",
};

it("requires comparable, fresh observations and a clear winner", () => {
  expect(winningAngles([sample(160), sample(100), sample(90)], now)).toEqual(["quick-check"]);
  expect(winningAngles([sample(160), sample(100), sample(90, 21)], now)).toEqual([]);
  expect(winningAngles([sample(160), sample(100), sample(90)], now + 31 * day)).toEqual([]);
  expect(winningAngles([sample(120), sample(100), sample(90)], now)).toEqual([]);
});
it("shows account then trend then editorial, with no false labels", () => {
  const hooks = rankedHooks("ru", "content", [], ["quick-check"], 0, now, [trend]);
  expect(hooks.map((h) => h.origin)).toEqual(["account", "trend", "evergreen"]);
  expect(new Set(hooks.map((h) => h.text)).size).toBe(3);
  const generic = rankedHooks("ru", "content", [], [], 0, now, [
    { ...trend, observedAt: now - 8 * day },
  ]);
  expect(generic.every((h) => h.origin === "evergreen")).toBe(true);
});
