import { describe, expect, it } from "vitest";
import { connectedAccountsPromptRule } from "./cabinet-help";
import { fallbackOkiNextIds, okiChatSuggestionChips, okiHasConnectedAccount, okiNextPromptRule, resolveOkiNextChips } from "./oki-next-steps";

const base = { lang: "ru" as const, socials: 0, hasInstagram: false, paid: false, hasKnowledge: false };

describe("OKI не предлагает подключить уже подключённый Instagram", () => {
  it("промпт называет подключённые @ники и запрещает предлагать подключение", () => {
    const rule = connectedAccountsPromptRule([{ platform: "instagram", username: "kosmos_f" }], "ru");
    expect(rule).toContain("Instagram @kosmos_f");
    expect(rule).toMatch(/НИКОГДА не предлагай «подключить Instagram»/);
    expect(rule).toContain("не ставь connect");
    expect(rule).toContain("публикацию в Instagram @kosmos_f");
  });
  it("просьба добавить ещё аккаунт - помогает подключить ещё один", () => {
    const rule = connectedAccountsPromptRule([{ platform: "instagram", username: "@a" }], "ru", true);
    expect(rule).toContain("Instagram @a");
    expect(rule).toContain("добавить ещё один аккаунт");
    expect(rule).not.toContain("НИКОГДА");
  });
  it("без аккаунтов подключение разрешено", () => {
    expect(connectedAccountsPromptRule([], "ru")).toContain("пока нет");
    expect(connectedAccountsPromptRule([], "en")).toContain("none yet");
  });
  it("правило чипов в промпте ограничивает connect", () => {
    expect(okiNextPromptRule()).toContain("connect ставь, только если соцсеть ещё не подключена");
  });
  it("okiHasConnectedAccount", () => {
    expect(okiHasConnectedAccount({ socials: 1 })).toBe(true);
    expect(okiHasConnectedAccount({ socials: 0, hasInstagram: true })).toBe(true);
    expect(okiHasConnectedAccount({ socials: 0 })).toBe(false);
  });
  it("метка модели [[oki-next:connect]] отфильтрована, когда аккаунт подключён", () => {
    for (const ctx of [{ ...base, socials: 1 }, { ...base, hasInstagram: true }, { ...base, paid: true, socials: 2, hasInstagram: true }]) {
      const res = resolveOkiNextChips("Давай подключим Instagram [[oki-next:connect,backing,variant]]", ctx);
      expect(res.chips.map((c) => c.id)).not.toContain("connect");
      expect(res.chips.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("ответ со словом «подключить» не даёт чип подключения при подключённом аккаунте", () => {
    for (const q of ["Да, я здесь!", "Что дальше?", "Придумать Reels"]) {
      const labels = okiChatSuggestionChips("ru", q, {
        socials: 1,
        hasInstagram: true,
        lastAnswer: "Чтобы публиковать, подключи аккаунт Instagram [[oki-next:connect,variant]]",
      }).map((c) => c.label);
      expect(labels).not.toContain("Подключить аккаунт");
    }
    for (const topicUser of ["Сделать видео с подложкой", "Придумать Reels", "Расписание"]) {
      expect(fallbackOkiNextIds({ ...base, socials: 1, lastUser: topicUser })).not.toContain("connect");
      expect(fallbackOkiNextIds({ ...base, hasInstagram: true, lastUser: topicUser })).not.toContain("connect");
    }
  });
  it("без подключённого аккаунта «Подключить аккаунт» показывается как раньше", () => {
    const labels = okiChatSuggestionChips("ru", "Да, я здесь!", { paid: false, socials: 0, lastAnswer: "Ок [[oki-next:connect,backing]]" }).map((c) => c.label);
    expect(labels).toContain("Подключить аккаунт");
    expect(fallbackOkiNextIds({ ...base })).toContain("connect");
  });
});
