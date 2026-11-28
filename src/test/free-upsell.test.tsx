import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...a: unknown[]) => act(...a),
  saveChatHelpTurn: vi.fn(),
  getChatHelpTurns: vi.fn(),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import {
  ChatVideoTimelineCtx,
  type ChatVideoTimelineApi,
} from "@/components/cabinet/chat-video-timeline-ctx";
import { LangProvider } from "@/lib/i18n";
import {
  ONB_START,
  applyOnboardingTier,
  onbReduce,
  parseOnboardingState,
  type OnbState,
} from "@/lib/onboarding-chat";

const UPSELL = "Хочешь полную распаковку и полный анализ?";

afterEach(() => {
  cleanup();
  act.mockReset();
});

function freeResults(extra: Partial<OnbState> = {}): OnbState {
  let s = applyOnboardingTier(ONB_START, false);
  s = onbReduce(s, { type: "answer", step: "focus", text: "Психолог" });
  s = onbReduce(s, { type: "detected", direction: { niche: "blog", subtype: "", source: "ai" } });
  s = onbReduce(s, { type: "confirm" });
  s = onbReduce(s, {
    type: "results",
    results: {
      headlines: [],
      hooks: [{ text: "Хук", caption: "" }],
      scripts: [],
      checks: [],
      generatedAt: "x",
    },
  });
  return { ...onbReduce(s, { type: "complete", at: "2026-11-26T19:00:00.000Z" }), ...extra };
}

function renderChat(state: OnbState, ctx: Partial<ChatVideoTimelineApi>) {
  const value: ChatVideoTimelineApi = { jobs: [], JobBlock: () => null, afterJobs: null, ...ctx };
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ChatVideoTimelineCtx.Provider value={value}>
        <OnboardingChat variant="tab" initialState={state} onDone={vi.fn()} />
      </ChatVideoTimelineCtx.Provider>
    </LangProvider>,
  );
}

describe("free user: express unpacking, no subscription offer after the first reel", () => {
  it("the free chat opens with the proactive express-unpacking intro and keeps it after the answer", () => {
    renderChat(freeResults(), { paid: false, readyCount: 0 });
    expect(
      screen.getByText(/Смотри, тебе первым делом нужно пройти экспресс-распаковку/),
    ).toBeTruthy();
    expect(screen.queryByText(new RegExp(UPSELL))).toBeNull();
    expect(screen.getByTestId("chat-composer").getAttribute("placeholder")).toBe("Напиши тут");
  });

  it("after one ready reel the old first-video offer is not shown and the server is not called", () => {
    renderChat(freeResults(), { paid: false, readyCount: 1, readyReels: 1, openPaywall: vi.fn() });
    expect(screen.queryByTestId("chat-upsell")).toBeNull();
    expect(screen.queryByTestId("chat-upsell-reels")).toBeNull();
    expect(screen.queryByText(new RegExp(UPSELL))).toBeNull();
    expect(screen.queryByRole("button", { name: "Оформить подписку" })).toBeNull();
    expect(act).not.toHaveBeenCalled();
  });

  it("even if the old offer was marked earlier, it does not appear after one or three reels", () => {
    renderChat(freeResults({ upsellAt: "2026-11-26T20:00:00.000Z" }), {
      paid: false,
      readyCount: 1,
      readyReels: 1,
      openPaywall: vi.fn(),
    });
    expect(screen.queryByText(new RegExp(UPSELL))).toBeNull();
    expect(screen.queryByTestId("chat-upsell")).toBeNull();
    expect(screen.queryByRole("button", { name: "Оформить подписку" })).toBeNull();
    expect(act).not.toHaveBeenCalled();
  });

  it("paid users never see the express intro or a subscription offer", () => {
    const paid = applyOnboardingTier(ONB_START, true);
    renderChat(paid, { paid: true, readyCount: 2, readyReels: 2, openPaywall: vi.fn() });
    expect(screen.queryByText(/экспресс-распаковку/)).toBeNull();
    expect(screen.queryByTestId("chat-upsell")).toBeNull();
    expect(screen.queryByTestId("chat-upsell-reels")).toBeNull();
    expect(act).not.toHaveBeenCalled();
  });
});

const REELS_OFFER =
  "Бесплатные ролики закончились. Оформи подписку - и собирай сколько нужно, плюс полноценная распаковка.";

describe("express unpacking: after three ready reels the chat offers the paid full unpacking once", () => {
  const seen = { upsellAt: "2026-11-26T20:00:00.000Z" };

  it("three ready reels: the assistant posts the offer by itself (text only - the button is pinned above the input), marked on the server", async () => {
    act.mockResolvedValue({
      ok: true,
      available: true,
      state: freeResults({ ...seen, upsellReelsAt: "2026-11-28T12:00:00.000Z" }),
    });
    const openPaywall = vi.fn();
    renderChat(freeResults(seen), { paid: false, readyCount: 3, readyReels: 3, openPaywall });
    await waitFor(() => expect(screen.getByTestId("chat-upsell-reels")).toBeTruthy());
    expect(screen.getByTestId("chat-upsell-reels").textContent).toContain(REELS_OFFER);
    expect(screen.getByTestId("chat-upsell-reels").textContent).not.toMatch(/—/);
    expect(screen.queryByText(new RegExp(UPSELL))).toBeNull();
    expect(screen.queryByTestId("chat-upsell")).toBeNull();
    // Кнопки в ленте нет: одна кнопка «Оформить подписку за …» закреплена над полем (кабинет).
    expect(screen.queryAllByRole("button", { name: /Оформить подписку/ })).toHaveLength(0);
    expect(act).toHaveBeenCalledTimes(1);
    expect((act.mock.calls[0]![0] as { data: { action: { type: string } } }).data.action.type).toBe(
      "upsell_reels_shown",
    );
  });

  it("fewer than three ready reels: no offer yet", () => {
    renderChat(freeResults(seen), {
      paid: false,
      readyCount: 2,
      readyReels: 2,
      openPaywall: vi.fn(),
    });
    expect(screen.queryByTestId("chat-upsell-reels")).toBeNull();
    expect(act).not.toHaveBeenCalled();
  });

  it("after a reload it is not duplicated: one message, no second server call", () => {
    renderChat(freeResults({ ...seen, upsellReelsAt: "2026-11-28T12:00:00.000Z" }), {
      paid: false,
      readyCount: 5,
      readyReels: 5,
      openPaywall: vi.fn(),
    });
    expect(screen.getAllByTestId("chat-upsell-reels")).toHaveLength(1);
    expect(screen.queryByText(new RegExp(UPSELL))).toBeNull();
    expect(screen.queryAllByRole("button", { name: /Оформить подписку/ })).toHaveLength(0);
    expect(act).not.toHaveBeenCalled();
  });

  it("paid users never get it", () => {
    const paid = applyOnboardingTier(ONB_START, true);
    renderChat(paid, { paid: true, readyCount: 3, readyReels: 9, openPaywall: vi.fn() });
    expect(screen.queryByTestId("chat-upsell-reels")).toBeNull();
    expect(act).not.toHaveBeenCalled();
  });

  it("the mark survives a reload and «пройти заново», and is set only once", () => {
    const s = parseOnboardingState(
      JSON.parse(
        JSON.stringify(
          onbReduce(freeResults(), { type: "upsell_reels_shown", at: "2026-11-28T12:00:00.000Z" }),
        ),
      ),
    );
    expect(s.upsellReelsAt).toBe("2026-11-28T12:00:00.000Z");
    expect(onbReduce(s, { type: "restart" }).upsellReelsAt).toBe("2026-11-28T12:00:00.000Z");
    expect(onbReduce(s, { type: "upsell_reels_shown", at: "later" }).upsellReelsAt).toBe(
      "2026-11-28T12:00:00.000Z",
    );
  });
});
