import { describe, expect, it } from "vitest";
import {
  fallbackRewriteHook,
  hookFollowUpActions,
  hookReactionLine,
  hookReactionReply,
  type HookAngleId,
} from "./oki-hook-triple";

describe("последовательный диалог по реакциям на хуки", () => {
  it("даёт живую реплику OKI на каждую реакцию без длинного тире и на «ты»", () => {
    for (const reaction of ["hit", "miss", "formal"] as const) {
      const ru = hookReactionReply(reaction, "ru");
      expect(ru.length).toBeGreaterThan(15);
      expect(ru).not.toMatch(/[—–]|тариф|Цех|\bвы\b/i);
      expect(hookReactionReply(reaction, "en").length).toBeGreaterThan(15);
      expect(hookReactionLine("Тестовый хук", reaction, "ru")).not.toMatch(/[—–]/);
    }
  });

  it("переписывает хук при «Мимо» и «Слишком официально», не повторяя прошлые варианты", () => {
    const angles: HookAngleId[] = ["pain", "myth", "story"];
    for (const angle of angles) {
      const first = "А если твой мозг можно починить за пару недель вместо года терапии?";
      const rewrite1 = fallbackRewriteHook({
        angle,
        hook: first,
        reaction: "miss",
        triedHooks: [],
        memory: { facts: "психология и выгорание", voice: "", stories: "клиент восстановился за 2 недели" },
        lang: "ru",
      });
      expect(rewrite1).not.toBe(first);
      expect(rewrite1.length).toBeLessThanOrEqual(120);
      expect(rewrite1).not.toMatch(/[—–]|тариф|Цех/i);

      const rewrite2 = fallbackRewriteHook({
        angle,
        hook: rewrite1,
        reaction: "formal",
        triedHooks: [first],
        memory: { facts: "психология и выгорание", voice: "", stories: "клиент восстановился за 2 недели" },
        lang: "ru",
      });
      expect(rewrite2).not.toBe(first);
      expect(rewrite2).not.toBe(rewrite1);
      expect(rewrite2).not.toMatch(/[—–]/);
    }
  });

  it("после «Зашло» предлагает следующие шаги по этому хуку прямо в чате", () => {
    const actions = hookFollowUpActions("А если твой мозг можно починить за пару недель?", "ru");
    expect(actions.map((a) => a.id)).toEqual(["film", "more"]);
    for (const a of actions) {
      expect(a.label).not.toMatch(/[—–]|тариф|Цех/i);
      expect(a.prompt).toContain("А если твой мозг можно починить");
      expect(a.prompt).not.toContain("cabinet:");
    }
  });
});
