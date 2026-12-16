import { beforeEach, describe, expect, it, vi } from "vitest";
import { explicitBriefHookFallback } from "@/lib/hook-brief-fallback";
import { hookPreviewFor, hookPreviewInput } from "@/lib/hook-preview.functions";

const hooks = vi.hoisted(() => ({ generate: vi.fn(), profile: vi.fn(), recent: vi.fn() }));
vi.mock("@/lib/niche-hooks.server", () => ({ generateBriefHooks: hooks.generate }));
vi.mock("@/lib/unpack.server", () => ({
  requireCabinet: vi.fn().mockResolvedValue(null), requireUnpack: vi.fn().mockResolvedValue(null),
  loadUnpackProfile: hooks.profile, loadRecentHooks: hooks.recent,
  hooksForPrompt: () => [],
}));

const base = { product: "курс домашней керамики", audience: "новички с маленькой кухней", lang: "ru" as const, count: 10 };
beforeEach(() => {
  hooks.profile.mockReset().mockResolvedValue(null);
  hooks.recent.mockReset().mockResolvedValue([]);
  hooks.generate.mockReset().mockRejectedValue(new Error("synthetic provider unavailable"));
});

describe("explicit brief fallback", () => {
  it("creates bounded and distinct hooks with no faked claims", () => {
    const result = explicitBriefHookFallback(base);
    expect(result).toHaveLength(10);
    expect(new Set(result).size).toBe(10);
    expect(result[0]).toBe("Для тех, кто узнаёт себя в «новички с маленькой кухней»: что проверить перед выбором «курс домашней керамики»?");
    expect(result.every((hook) => hook.length <= 140)).toBe(true);
    expect(result.join(" ")).not.toMatch(/гарант|\d+%|мой клиент|реклама|коммент/iu);
  });

  it("does not reproduce contacts, secrets or percentage promises", () => {
    expect(explicitBriefHookFallback({ ...base, product: "курс example@example.com", audience: "api_key=x" })).toEqual([]);
    expect(explicitBriefHookFallback({ ...base, product: "Гарантированный результат 100%", audience: "" })).toEqual([]);
    expect(explicitBriefHookFallback({ ...base, product: "курс 3D", audience: "" })[0]).toMatch(/курс 3D/);
  });

  it("provider failure uses explicit product and audience instead of another old niche", async () => {
    hooks.profile.mockResolvedValue({ hookAngles: ["Старый профиль ресторана"] });
    const input = hookPreviewInput.parse({ niche: "blog", codeWord: "", ...base, count: 3 });
    const result = await hookPreviewFor("fixture-author", input);
    expect(hooks.generate).toHaveBeenCalledTimes(1);
    expect(result.source).toBe("templates");
    expect(result.hooks).toEqual(explicitBriefHookFallback(input));
    expect(result.hooks.join(" ")).not.toContain("ресторана");
  });

  it("keeps the explicit topic even when all relevant patterns appear in history", async () => {
    hooks.profile.mockResolvedValue({ hookAngles: ["Старый профиль ресторана"] });
    const input = hookPreviewInput.parse({ niche: "blog", codeWord: "", ...base, count: 3 });
    hooks.recent.mockResolvedValue(explicitBriefHookFallback(input));
    const result = await hookPreviewFor("fixture-author", input);
    expect(result.hooks).toEqual(explicitBriefHookFallback(input));
    expect(result.hooks.join(" ")).not.toContain("ресторана");
  });

  it("does not change the default niche fallback when the brief has no safe labels", async () => {
    const input = hookPreviewInput.parse({ niche: "blog", codeWord: "", count: 3 });
    const result = await hookPreviewFor("fixture-author", input);
    expect(result.source).toBe("templates");
    expect(result.hooks).toHaveLength(3);
  });
});
