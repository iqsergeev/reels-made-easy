import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { SubscriptionUntil } from "@/components/cabinet/SubscriptionUntil";
import { LangProvider } from "@/lib/i18n";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";

// 16 Nov 2026, 10:00 MSK.
const now = new Date("2026-11-16T07:00:00.000Z");
const HINT = "Автопубликация не входит в «Базовый» · доступ зависит от подписки";

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

function calendar(props: Partial<React.ComponentProps<typeof AutopostCalendar>> = {}) {
  const onOpenProfile = vi.fn();
  wrap(
    <AutopostCalendar
        tab="calendar"
      items={[]}
      autopostActive
      onOpenProfile={onOpenProfile}
      onCreate={() => undefined}
      now={now}
      {...props}
    />,
  );
  return { onOpenProfile };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("subscription end helpers", () => {
  it("counts days left and flags the last five", () => {
    expect(subscriptionDaysLeft("2026-12-16T07:00:00.000Z", now.getTime())).toBe(30);
    expect(subscriptionDaysLeft("2026-11-21T07:00:00.000Z", now.getTime())).toBe(5);
    expect(subscriptionDaysLeft("2026-11-16T08:00:00.000Z", now.getTime())).toBe(1);
    expect(subscriptionDaysLeft("2026-11-15T08:00:00.000Z", now.getTime())).toBe(0);
    expect(subscriptionRenewSoon("2026-11-21T07:00:00.000Z", now.getTime())).toBe(true);
    expect(subscriptionRenewSoon("2026-11-21T08:00:00.000Z", now.getTime())).toBe(false);
  });
});

describe("Calendar for a paid user", () => {
  it("hides the price and sends to the Instagram section of profile settings", () => {
    const { onOpenProfile } = calendar({ subscriptionExpiresAt: "2026-12-16T07:00:00.000Z" });
    expect(screen.queryByText(HINT)).toBeNull();
    expect(
      screen.getByText("Подключи Instagram, чтобы автопубликация заработала"),
    ).toBeInTheDocument();
    // Срок тарифа теперь в «Настройках профиля», в календаре его нет, пока до конца далеко.
    expect(screen.queryByText(/Подписка действует до/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Продлить" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Подключить Instagram" }));
    expect(onOpenProfile).toHaveBeenCalledWith("instagram");
  });

  it("reminds to renew in the last five days and opens the plan section", () => {
    const { onOpenProfile } = calendar({
      subscriptionExpiresAt: "2026-11-19T07:00:00.000Z",
      username: "coffee.spb",
    });
    expect(screen.getByText("Подписка заканчивается через 3 дня.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Продлить/ }));
    expect(onOpenProfile).toHaveBeenCalledWith("plan");
    expect(screen.queryByText("Подключи Instagram, чтобы автопубликация заработала")).toBeNull();
    // Отключение Instagram тоже переехало в профиль.
    expect(screen.queryByRole("button", { name: "Отключить Instagram" })).toBeNull();
  });

  it("does not show the autopost price card to users without a subscription", () => {
    calendar({ autopostActive: false });
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.queryByRole("button", { name: /Оформить подписку/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Подключить Instagram" })).toBeNull();
  });
});

describe("SubscriptionUntil", () => {
  it("says the plan expires today on the last day", () => {
    wrap(
      <SubscriptionUntil
        expiresAt="2026-11-16T08:00:00.000Z"
        now={now}
        onRenew={() => undefined}
      />,
    );
    expect(screen.getByText("Осталось 1 день")).toBeInTheDocument();
  });
});
