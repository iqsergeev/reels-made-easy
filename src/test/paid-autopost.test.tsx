import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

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
const HINT = "Автопубликация входит в подписку 1 590 ₽ · один аккаунт Instagram";

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

function calendar(props: Partial<React.ComponentProps<typeof AutopostCalendar>> = {}) {
  const onRenew = vi.fn();
  const onConnect = vi.fn();
  wrap(
    <AutopostCalendar
      items={[]}
      autopostActive
      onConnect={onConnect}
      onDisconnect={() => undefined}
      onCreate={() => undefined}
      onRenew={onRenew}
      now={now}
      {...props}
    />,
  );
  return { onRenew, onConnect };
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
  it("hides the price, asks to connect Instagram and shows the plan end", () => {
    const { onConnect } = calendar({ subscriptionExpiresAt: "2026-12-16T07:00:00.000Z" });
    expect(screen.queryByText(HINT)).toBeNull();
    expect(
      screen.getByText("Подключите Instagram, чтобы автопубликация заработала"),
    ).toBeInTheDocument();
    expect(screen.getByText("Тариф действует до 16 декабря 2026 г.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Продлить" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Подключить Instagram" }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it("highlights the end date with «Продлить» in the last five days", () => {
    const { onRenew } = calendar({
      subscriptionExpiresAt: "2026-11-19T07:00:00.000Z",
      username: "coffee.spb",
    });
    expect(screen.getByRole("status")).toHaveTextContent("Тариф действует до 19 ноября 2026 г.");
    expect(screen.getByText("Осталось 3 дня")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Продлить" }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Подключите Instagram, чтобы автопубликация заработала")).toBeNull();
  });

  it("keeps the price hint for users without a subscription", () => {
    calendar({ autopostActive: false });
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.queryByText(/Тариф действует до/)).toBeNull();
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
