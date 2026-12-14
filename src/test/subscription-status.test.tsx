import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SubscriptionStatus, formatSubscriptionEnd } from "@/components/cabinet/SubscriptionStatus";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

function show(props: Partial<React.ComponentProps<typeof SubscriptionStatus>> = {}) {
  const onSubscribe = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SubscriptionStatus active={false} onSubscribe={onSubscribe} {...props} />
    </LangProvider>,
  );
  return onSubscribe;
}

describe("SubscriptionStatus", () => {
  it("formats the end date as DD.MM in Moscow time", () => {
    expect(formatSubscriptionEnd("2027-01-14T10:00:00Z")).toBe("14.01");
    expect(formatSubscriptionEnd("2026-12-31T22:30:00Z")).toBe("01.01");
    expect(formatSubscriptionEnd(null)).toBe("");
    expect(formatSubscriptionEnd("nope")).toBe("");
  });

  it("subscriber: «Подписка активна до ДД.ММ», no button", () => {
    show({ active: true, expiresAt: "2027-01-14T10:00:00Z" });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Подписка активна до 14.01");
    expect(screen.queryByTestId("subscription-status-subscribe")).toBeNull();
  });

  it("subscriber without a date: just «Подписка активна»", () => {
    show({ active: true, expiresAt: null });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Подписка активна");
  });

  it("free: «Без подписки» and the «Оформить» button opens billing", () => {
    const onSubscribe = show({ active: false });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Без подписки");
    fireEvent.click(screen.getByTestId("subscription-status-subscribe"));
    expect(onSubscribe).toHaveBeenCalledTimes(1);
  });
});
