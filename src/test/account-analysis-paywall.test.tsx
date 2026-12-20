import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(async () => ({accountId: "my-instagram", state: "unavailable", reason: "subscription"})),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));

import { AnalysisPaywallCard, AnalysisPaywallDialog, analysisPaywallText } from "@/components/cabinet/AnalysisPaywall";
import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { analysisEntry } from "@/lib/account-analysis";
import { canCreateBatch, DEMO_VIDEOS } from "@/lib/demo-limit";
import { parseCabinetSection } from "@/lib/cabinet-section";
import { CREDIT_COSTS } from "@/lib/credits";

afterEach(() => cleanup());

describe("«Разбор аккаунта»: заглушка без подписки (1.458)", () => {
  it("текст: тратит кредиты и доступен по подписке, короткое тире, без «тариф»", () => {
    const t = analysisPaywallText();
    expect(t).toContain(CREDIT_COSTS.analysis + " кредитов");
    expect(t).toContain("подписк");
    expect(t).not.toMatch(/тариф|токен|—/);
  });
  it("меню: без подписки - заглушка, с подпиской или владельцу - раздел", () => {
    expect(analysisEntry({ plan: "demo", admin: false })).toBe("paywall");
    expect(analysisEntry({ plan: "active", admin: false })).toBe("open");
    expect(analysisEntry({ plan: "demo", admin: true })).toBe("open");
  });
  it("окно-заглушка: «Оформить подписку» ведёт на экран подписки", () => {
    const onSubscribe = vi.fn();
    const onOpenChange = vi.fn();
    render(<AnalysisPaywallDialog open onOpenChange={onOpenChange} onSubscribe={onSubscribe} />);
    expect(screen.getByTestId("analysis-paywall").textContent).toContain("кредит");
    fireEvent.click(screen.getByTestId("analysis-paywall-subscribe"));
    expect(onSubscribe).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("карточка в самом разделе - та же заглушка", () => {
    const onSubscribe = vi.fn();
    render(<AnalysisPaywallCard onSubscribe={onSubscribe} />);
    fireEvent.click(screen.getByTestId("analysis-paywall-subscribe"));
    expect(onSubscribe).toHaveBeenCalled();
  });
  it("разбор без подписки показывает ограничение прямо в чате, не открывая другой экран", async () => {
    const onOpenSection = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat initialTurns={[]} onOpenSection={onOpenSection}
          socialAccounts={[{ id: "my-instagram", platform: "instagram", username: "test" }]} />
      </LangProvider>,
    );
    const chip = screen.getByTestId("assistant-start-unpack");
    expect(chip.textContent).toContain("Разобрать аккаунт");
    fireEvent.click(chip);
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    const messages = await screen.findAllByText(/Для разбора аккаунта нужна подписка/);
    expect(messages.length).toBeGreaterThan(0);
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(screen.queryByTestId("chat-unpack-full")).toBeNull();
  });
  it("старые ссылки на распаковку ведут в «Разбор аккаунта»", () => {
    for (const s of ["?section=unpack", "?section=niche", "?section=direction", "?section=memory"]) expect(parseCabinetSection(s)).toBe("analysis");
  });
  it("бесплатные подложки не тронуты: воронка без заглушки, демо-партия по-прежнему доступна", () => {
    // Заглушка висит только на входах в «Разбор аккаунта»: ни один экран подложек и сборки её не использует.
    const users = readdirSync("src/components/cabinet").filter((f) => /\.tsx$/.test(f) && readFileSync("src/components/cabinet/" + f, "utf8").match(/AnalysisPaywall|analysisEntry/));
    expect(users.sort()).toEqual(["AccountAnalysis.tsx", "AnalysisPaywall.tsx"]);
    expect(DEMO_VIDEOS).toBeGreaterThan(0);
    expect(canCreateBatch({ active: false, usedVideos: 0 } as never)).toBe(true);
  });
});
