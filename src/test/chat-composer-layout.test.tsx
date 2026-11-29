import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: vi.fn(),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ONB_START, applyOnboardingTier, type OnbState } from "@/lib/onboarding-chat";

afterEach(() => cleanup());

function mount(state: OnbState, lead?: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat
        variant="tab"
        initialState={state}
        onDone={vi.fn()}
        {...(lead ? { composerLead: lead } : {})}
      />
    </LangProvider>,
  );
}

describe("поле ввода чата", () => {
  it("пока нет ни одного сообщения - по центру, с плюсом слева, микрофоном и кнопкой отправки справа", () => {
    mount(applyOnboardingTier({ ...ONB_START }, false), <button data-testid="dock-toggle">+</button>);
    const section = document.querySelector(".onb-chat")!;
    expect(section.getAttribute("data-empty")).toBe("true");
    expect(screen.getByTestId("onb-empty-spacer")).toBeTruthy();
    const box = screen.getByTestId("chat-composer-box");
    expect(box.className).toContain("rounded-3xl");
    expect(box.contains(screen.getByTestId("dock-toggle"))).toBe(true);
    const send = screen.getByTestId("chat-composer-send") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    // 16px - iOS не приближает страницу при фокусе.
    expect(screen.getByTestId("chat-composer").className).toContain("text-[16px]");
    expect(screen.getByTestId("onb-composer").className).not.toContain("mt-auto");
  });

  it("после первого сообщения поле встаёт вниз", () => {
    const s = applyOnboardingTier({ ...ONB_START }, false);
    mount({ ...s, answers: { ...s.answers, focus: "Продаю квартиры" }, step: "direction" } as OnbState);
    const section = document.querySelector(".onb-chat")!;
    expect(section.getAttribute("data-empty")).toBeNull();
    expect(screen.queryByTestId("onb-empty-spacer")).toBeNull();
    expect(screen.getByTestId("onb-composer").className).toContain("mt-auto");
  });
});

describe("закреплённая оболочка чата на телефоне", () => {
  it("чат не включает документный режим: шапка и поле закреплены, прокручивается лента", async () => {
    const { readFileSync } = await import("node:fs");
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cab).toContain("const CHAT_AS_DOCUMENT = false;");
    expect(cab).toContain('screen === "chat" && CHAT_AS_DOCUMENT');
    expect(cab).toContain("h-[var(--vvh,100dvh)]");
  });
});
