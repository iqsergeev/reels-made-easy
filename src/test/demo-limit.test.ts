import { describe, expect, it } from "vitest";
import {
  DEMO_HOOK_LIMIT_MESSAGE,
  DEMO_LIMIT_MESSAGE,
  DEMO_VIDEOS,
  DEMO_YAPPING_LIMIT_MESSAGE,
  FREE_EXPRESS_LIMIT_MESSAGE,
  FREE_LIMITS,
  FREE_YAPPING_SCENARIOS,
  checkFreeBatch,
  checkFreeExpressQuestion,
  checkFreeYappingScenario,
  remainingDemoYapping,
  reusedBackingPaths,
  canAcceptDemoAssets,
  canCreateBatch,
  countsTowardDemo,
  demoAssetsOverflowMessage,
  isDemoLimitError,
  needsPayment,
  parseDemoOverflowMessage,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "@/lib/demo-limit";

describe("demo video limit", () => {
  it("lets a new demo account start with one clip", () => {
    expect(DEMO_VIDEOS).toBe(5);
    expect(canCreateBatch({ active: false, usedVideos: 0 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 0 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 0, incoming: 1 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 0, incoming: 3 })).toBe(true);
  });

  it("allows another demo batch while clips remain", () => {
    expect(remainingDemoVideos(1)).toBe(4);
    expect(canCreateBatch({ active: false, usedVideos: 1 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 1 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 1, incoming: 4 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 1, incoming: 5 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 4, incoming: 1 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 4, incoming: 2 })).toBe(false);
  });

  it("requires payment after the five-clip allowance", () => {
    expect(remainingDemoVideos(5)).toBe(0);
    expect(canCreateBatch({ active: false, usedVideos: 5 })).toBe(false);
    expect(needsPayment({ active: false, usedVideos: 5 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 5 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 5, incoming: 1 })).toBe(false);
  });

  it("never limits an active subscription", () => {
    expect(canCreateBatch({ active: true, usedVideos: 0 })).toBe(true);
    expect(canCreateBatch({ active: true, usedVideos: 40 })).toBe(true);
    expect(needsPayment({ active: true, usedVideos: 40 })).toBe(false);
  });

  it("does not count failed batches toward the demo", () => {
    expect(countsTowardDemo("queued")).toBe(true);
    expect(countsTowardDemo("processing")).toBe(true);
    expect(countsTowardDemo("ready")).toBe(true);
    expect(countsTowardDemo("failed")).toBe(false);
    expect(
      usedVideosFromBatches([
        { source_count: 1, status: "ready" },
        { source_count: 2, status: "failed" },
        { sourceCount: 1, status: "queued" },
      ]),
    ).toBe(2);
  });

  it("recognises the database trigger error and overflow copy", () => {
    expect(isDemoLimitError({ message: "demo_limit_reached" })).toBe(true);
    expect(isDemoLimitError({ message: "duplicate key value" })).toBe(false);
    expect(isDemoLimitError(null)).toBe(false);
    expect(demoAssetsOverflowMessage(1)).toBe("В демо можно загрузить ещё 1 подложку.");
    expect(demoAssetsOverflowMessage(2)).toBe("В демо можно загрузить ещё 2 подложки.");
    expect(parseDemoOverflowMessage("В демо можно загрузить ещё 2 подложки.")).toBe(2);
    expect(parseDemoOverflowMessage("В демо можно загрузить ещё 1 подложку.")).toBe(1);
    expect(parseDemoOverflowMessage("другое")).toBeNull();
  });
});

describe("бесплатный тариф: пять подложек и один заголовок на подложку", () => {
  it("числа лимитов в одном месте", () => {
    expect(FREE_LIMITS).toEqual({ backings: 5, hooksPerBacking: 1, expressQuestions: 5, yappingScenarios: 5 });
  });

  it("шестая подложка - карточка тарифа, пятая ещё можно", () => {
    expect(checkFreeBatch({ active: false, usedVideos: 4, usedPaths: [], incomingPaths: ["a"] }).ok).toBe(true);
    const sixth = checkFreeBatch({ active: false, usedVideos: 5, usedPaths: [], incomingPaths: ["f"] });
    expect(sixth).toMatchObject({ ok: false, paymentRequired: true, code: "backings", error: DEMO_LIMIT_MESSAGE });
  });

  it("второй заголовок на ту же подложку и повтор внутри набора - только по подписке", () => {
    const again = checkFreeBatch({ active: false, usedVideos: 1, usedPaths: ["u/a.mp4"], incomingPaths: ["u/a.mp4"] });
    expect(again).toMatchObject({ ok: false, paymentRequired: true, code: "hooks", error: DEMO_HOOK_LIMIT_MESSAGE });
    const twice = checkFreeBatch({ active: false, usedVideos: 0, usedPaths: [], incomingPaths: ["u/b.mp4", "u/b.mp4"] });
    expect(twice).toMatchObject({ ok: false, code: "hooks" });
    expect(reusedBackingPaths(["x"], ["y", "x"])).toEqual(["x"]);
  });

  it("с активной подпиской ограничений нет", () => {
    expect(checkFreeBatch({ active: true, usedVideos: 50, usedPaths: ["u/a.mp4"], incomingPaths: ["u/a.mp4"] }).ok).toBe(true);
    expect(checkFreeExpressQuestion({ active: true, answered: 20 }).ok).toBe(true);
  });

  it("быстрая база знаний о тебе: шестой вопрос бесплатно нельзя", () => {
    expect(checkFreeExpressQuestion({ active: false, answered: 4 }).ok).toBe(true);
    expect(checkFreeExpressQuestion({ active: false, answered: 5 })).toMatchObject({ ok: false, code: "express", error: FREE_EXPRESS_LIMIT_MESSAGE });
  });

  it("Яппинг в демо-доступе: 1-5 сценариев разрешены, 6-й блокируется, на подписке без лимита", () => {
    expect(FREE_YAPPING_SCENARIOS).toBe(5);
    expect(remainingDemoYapping(0)).toBe(5);
    expect(remainingDemoYapping(3)).toBe(2);
    expect(remainingDemoYapping(5)).toBe(0);
    for (let used = 0; used < 5; used++) {
      expect(checkFreeYappingScenario({ active: false, usedScenarios: used }).ok).toBe(true);
    }
    expect(checkFreeYappingScenario({ active: false, usedScenarios: 5 })).toMatchObject({
      ok: false,
      paymentRequired: true,
      code: "yapping",
      error: DEMO_YAPPING_LIMIT_MESSAGE,
    });
    expect(checkFreeYappingScenario({ active: true, usedScenarios: 50 }).ok).toBe(true);
  });
});
