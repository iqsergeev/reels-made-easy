import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { canOkiVoice, OKI_VOICE_LOCK_HINT_RU } from "@/lib/oki-voice-access";
import { remainingBackingsLabel, OkiFreeStart } from "@/components/cabinet/OkiFreeStart";
import { FreeBackingCounter } from "@/components/cabinet/FreeBackingCounter";
import { DemoPaywall } from "@/components/cabinet/DemoEnded";
import { ChatMicButton } from "@/components/cabinet/ChatMicButton";
import { LangProvider } from "@/lib/i18n";
import { FREE_LIMITS } from "@/lib/demo-limit";
import { planBackingSegments } from "@/lib/backing-split";

vi.mock("@/lib/oki-sales.functions", () => ({
  getOkiSalesContext: vi.fn(async () => ({
    known: true,
    userId: "free-user",
    paid: false,
    hasProfile: false,
    summary: "",
    pain: "",
    hook: "",
    scenarios: 0,
    reels: 0,
  })),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const wrap = (node: React.ReactNode) =>
  render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("canOkiVoice", () => {
  it("голос только у подписки или владельца", () => {
    expect(canOkiVoice({ active: false, admin: false })).toBe(false);
    expect(canOkiVoice({ active: true, admin: false })).toBe(true);
    expect(canOkiVoice({ active: false, admin: true })).toBe(true);
  });
});

describe("бесплатный старт OKI", () => {
  it("показывает лицо, тёплый текст, цены пакетов и остаток подложек", async () => {
    wrap(<OkiFreeStart remaining={5} onOpenPlan={() => undefined} />);
    expect(screen.getByTestId("oki-free-start-face")).toBeTruthy();
    expect(screen.getByText(/Привет, я OKI/)).toBeTruthy();
    expect(screen.getByTestId("oki-free-remaining")).toHaveTextContent("осталось 5 из 5");
    expect(screen.getByText(/1 690 ₽/)).toBeTruthy();
    expect(screen.getByText(/4 990 ₽/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("oki-sales")).toBeTruthy());
    expect(screen.getByTestId("oki-sales").getAttribute("data-point")).toBe("free-start");
  });

  it("на 5 из 5 показывает карточку лимита", async () => {
    wrap(<FreeBackingCounter remaining={0} onOpenPlan={() => undefined} />);
    expect(screen.getByTestId("free-backing-counter")).toHaveTextContent("осталось 0 из 5");
    await waitFor(() => expect(screen.getByTestId("oki-sales").getAttribute("data-point")).toBe("limit"));
  });

  it("экран после лимита больше не жёсткая оплата", () => {
    wrap(<DemoPaywall remaining={0} onOpenPlan={() => undefined} />);
    expect(screen.getByTestId("oki-free-start")).toBeTruthy();
    expect(screen.queryByText(/Демо закончилось/)).toBeNull();
  });

  it("счётчик и лимиты совпадают с FREE_LIMITS", () => {
    expect(FREE_LIMITS).toEqual({ backings: 5, hooksPerBacking: 1, expressQuestions: 5 });
    expect(remainingBackingsLabel(3)).toBe("осталось 3 из 5");
  });
});

describe("замок голоса на бесплатной версии", () => {
  it("микрофон показывает подсказку и не начинает запись", () => {
    wrap(
      <ChatMicButton
        value=""
        onChange={() => undefined}
        locked
        lockHint={OKI_VOICE_LOCK_HINT_RU}
      />,
    );
    const mic = screen.getByTestId("chat-mic");
    expect(mic.getAttribute("data-locked")).toBe("true");
    fireEvent.click(mic);
    expect(screen.getByTestId("chat-mic-notice")).toHaveTextContent(OKI_VOICE_LOCK_HINT_RU);
  });
});

describe("нарезка 10-15 секунд", () => {
  it("минута даёт четыре куска по 15 секунд", () => {
    const plan = planBackingSegments(60);
    expect(plan).toHaveLength(4);
    expect(plan.every((p) => p.durationSec <= 15)).toBe(true);
  });
});
