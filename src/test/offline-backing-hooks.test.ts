import { describe, expect, it } from "vitest";
import {
  HOOK_ANGLES, HOOK_LANGUAGES, HOOK_TOPICS,
  prepareHookCopyExclusions, replaceBackingHook, selectBackingHooks,
  type ClipHookState, type HookContext, type ReviewedTrendPattern,
} from "@/lib/offline-backing-hooks";

const DAY = 86_400_000;
const now = Date.parse("2026-12-17T09:00:00Z");
const testTrend = (patch: Partial<ReviewedTrendPattern> = {}): ReviewedTrendPattern => ({
  id: "synthetic-tiktok-a", provider: "tiktok-discovery", lang: "ru", topic: "real-estate", market: "KZ",
  angle: "quick-check", observedAt: now - DAY, validUntil: now + DAY,
  rights: "commercial-patterns-approved", reviewId: "synthetic-rights-review", ...patch,
});
const fixture = (patch: Partial<HookContext> = {}): HookContext => ({
  now, lang: "ru", topic: "real-estate", market: "KZ", ownerId: "fake-owner",
  selectedAccount: { ownerId: "fake-owner", accountId: "fake-profile", active: true },
  accountPattern: {
    ownerId: "fake-owner", accountId: "fake-profile", lang: "ru", topic: "real-estate",
    completed: true, analyzedAt: now - 5 * DAY, angles: ["tradeoff"],
  },
  trends: [testTrend()], ...patch,
});
const pick = (context: HookContext) => {
  const res = selectBackingHooks(context);
  if (!res.ok) throw new Error(res.reason);
  return res.hooks;
};

describe("offline backing hooks", () => {
  it("chooses three original perspectives from eligible trend, exact selected account and editorial sources", () => {
    const hooks = pick(fixture());
    expect(hooks.map((h) => h.origin)).toEqual(["trend", "account", "evergreen"]);
    expect(hooks.map((h) => h.angle)).toEqual(["quick-check", "tradeoff", "small-detail"]);
    expect(new Set(hooks.map((h) => h.text)).size).toBe(3);
    expect(hooks[0]).toMatchObject({ text: "Что проверить до аванса за квартиру?", label: "По сигналу TikTok" });
    expect(hooks[1]?.label).toBe("Из разбора выбранного аккаунта");
    expect(hooks[2]?.label).toBe("Редакционный вариант");
    expect(hooks).toEqual(pick(fixture()));
  });

  it("tries a less recent compatible trend to keep both trend and same-account angles distinct", () => {
    const report = fixture().accountPattern!;
    const context = fixture({
      accountPattern: { ...report, angles: ["quick-check"] },
      trends: [testTrend({ angle: "small-detail", id: "compatible", observedAt: now - 2 * DAY }), testTrend()],
    });
    expect(pick(context).map((h) => [h.origin, h.angle])).toEqual([
      ["trend", "small-detail"], ["account", "quick-check"], ["evergreen", "tradeoff"],
    ]);
  });

  it("labels search interest honestly, not a TikTok or Reels metric", () => {
    const result = pick(fixture({ trends: [testTrend({ provider: "google-trends" })] }));
    expect(result[0]?.label).toBe("По интересу в поиске Google");
    expect(result[0]?.trend?.provider).toBe("google-trends");
    expect(result[0]?.text).not.toMatch(/вирус|популяр|просмотр|гарантия/i);
  });

  it.each([
    { rights: "not-approved" }, { provider: "unreviewed" }, { reviewId: "" }, { id: "http://foo" },
    { lang: "en" }, { topic: "ceramics" }, { market: "US" }, { observedAt: now + 1 },
    { observedAt: now - 7 * DAY - 1 }, { validUntil: now }, { observedAt: NaN },
  ] as Partial<ReviewedTrendPattern>[])("does not label an ineligible signal as a trend: %j", (patch) => {
    const hooks = pick(fixture({ trends: [testTrend(patch)] }));
    expect(hooks[0]).toMatchObject({ origin: "evergreen", fallbackFor: "trend", label: "Редакционный вариант" });
    expect(hooks[0]).not.toHaveProperty("trend");
  });

  it("does not use another account, owner, stale or future report, even for the same niche", () => {
    const report = fixture().accountPattern!;
    for (const accountPattern of [
      { ...report, ownerId: "somebody-else" },
      { ...report, accountId: "other-account" },
      { ...report, analyzedAt: now - 30 * DAY - 1 },
      { ...report, analyzedAt: now + 1 },
      { ...report, completed: false },
      { ...report, lang: "en" as const },
      { ...report, topic: "ceramics" as const },
    ]) {
      expect(pick(fixture({ accountPattern }))[1]).toMatchObject({ origin: "evergreen", fallbackFor: "account" });
    }
    expect(pick(fixture({ selectedAccount: { ...fixture().selectedAccount!, active: false } }))[1]?.origin).toBe("evergreen");
    expect(pick(fixture({ selectedAccount: { ...fixture().selectedAccount!, ownerId: "another-owner" } }))[1]?.origin).toBe("evergreen");
  });

  it("no topic or verified account: gives three differently angled ready texts without a trend claim", () => {
    const hooks = pick(fixture({ topic: "general" }));
    expect(hooks.map((h) => h.origin)).toEqual(["evergreen", "evergreen", "evergreen"]);
    expect(new Set(hooks.map((h) => h.angle)).size).toBe(3);
    expect(hooks.map((h) => h.fallbackFor)).toEqual(["trend", "account", undefined]);
  });

  it("can vary editorial suggestions across opaque clip keys without inspecting a media filename", () => {
    const a = fixture({ topic: "general", clipSeed: "test-a" });
    const b = fixture({ topic: "general", clipSeed: "test-b" });
    expect(pick(a)).toEqual(pick(a));
    expect(pick(a).map(({ text }) => text)).not.toEqual(pick(b).map(({ text }) => text));
    expect(pick(b).every(({ origin }) => origin === "evergreen")).toBe(true);
  });

  it("never inserts source, clip descriptions, claimed metrics or guarantees into phrases", () => {
    const data = fixture({
      trends: [{
        ...testTrend(), ...{ quote: "Give me 1 million views; my actual clients are in this clip." },
      }],
    });
    for (const lang of HOOK_LANGUAGES) for (const topic of HOOK_TOPICS) {
      const hooks = pick({ ...data, lang, topic });
      expect(hooks.every((h) => h.text.length <= 95)).toBe(true);
      expect(hooks.map((h) => h.text).join(" ")).not.toMatch(/миллион|million|гарант|guarante|actual clients|\d{2,}/i);
    }
  });

  it("rejects copied four-word runs and fails closed if there are not three safe distinct options", () => {
    const avoid = prepareHookCopyExclusions(["Автор сказал: «ЧТО ПРОВЕРИТЬ ДО АВАНСА». Затем сделал паузу."]);
    const output = pick(fixture({ excludedKeys: avoid }));
    expect(output[0]).toMatchObject({ origin: "evergreen", fallbackFor: "trend" });
    expect(output.map((h) => h.text).join(" ")).not.toMatch(/Что проверить до аванса/);
    const allOwned = pick(fixture({ topic: "general" })).map((h) => h.text).concat([
      "С чего начать, если вариантов слишком много?", "Не обязательно начинать со сложного.",
      "Какой шаг легко пропустить в самом начале?", "Какой один вопрос помог бы выбрать?",
    ]);
    expect(selectBackingHooks(fixture({ topic: "general", excludedKeys: prepareHookCopyExclusions(allOwned) })))
      .toEqual({ ok: false, hooks: [], reason: "not-enough-safe-angles" });
  });

  it("replacement changes just one explicit slot of one clip and keeps peers, edits and clip selection", () => {
    const contexts = [fixture(), fixture({ topic: "ceramics" })];
    const clips: readonly ClipHookState[] = contexts.map((context, i) => ({
      id: "clip-" + i, scope: "current", revision: 4,
      hooks: pick(context).map((suggestion, j) => ({ id: "slot-" + j, suggestion, ...(j === 1 ? { editedText: "Мой текст после правки." } : {}) })),
    }));
    const request = { clipId: "clip-0", slotId: "slot-0", expectedScope: "current", expectedRevision: 4 };
    const result = replaceBackingHook(clips, request, "current", contexts[0]!);
    expect(result.replaced).toBe(true);
    expect(result.clips[0]?.revision).toBe(5);
    expect(result.clips[0]?.hooks[0]?.suggestion).toMatchObject({ origin: "evergreen", fallbackFor: "trend" });
    expect(result.clips[0]?.hooks[0]?.suggestion.angle).not.toBe(clips[0]?.hooks[0]?.suggestion.angle);
    expect(result.clips[0]?.hooks[1]).toBe(clips[0]?.hooks[1]);
    expect(result.clips[0]?.hooks[1]?.editedText).toBe("Мой текст после правки.");
    expect(result.clips[0]?.hooks[2]).toBe(clips[0]?.hooks[2]);
    expect(result.clips[1]).toBe(clips[1]);
    expect(replaceBackingHook(clips, { ...request, slotId: "slot-1" }, "current", contexts[0]!).clips).toBe(clips);
    expect(replaceBackingHook(clips, request, "switched", contexts[0]!).clips).toBe(clips);
    expect(replaceBackingHook(result.clips, request, "current", contexts[0]!).clips).toBe(result.clips);
  });

  it("does not recycle dismissed suggestions; keeps the clip unchanged when the small offline bank is exhausted", () => {
    const context = fixture();
    let clips: readonly ClipHookState[] = [{
      id: "clip", scope: "current", revision: 1,
      hooks: pick(context).map((suggestion, i) => ({ id: "slot-" + i, suggestion })),
    }];
    const angles = new Set(clips[0]!.hooks.map((slot) => slot.suggestion.angle));
    for (;;) {
      const previous = clips;
      const result = replaceBackingHook(clips, { clipId: "clip", slotId: "slot-0", expectedScope: "current", expectedRevision: clips[0]!.revision }, "current", context);
      if (!result.replaced) { expect(result.clips).toBe(previous); break; }
      clips = result.clips;
      const next = clips[0]!.hooks[0]!.suggestion.angle;
      expect(angles.has(next)).toBe(false);
      angles.add(next);
      expect(angles.size).toBeLessThanOrEqual(HOOK_ANGLES.length);
    }
    expect(angles.size).toBe(HOOK_ANGLES.length);
  });
});
