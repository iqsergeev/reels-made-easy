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

  it("subscriber: autopilot status first, «Подписка активна до ДД.ММ» below, no button", () => {
    show({ active: true, expiresAt: "2027-01-14T10:00:00Z" });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Автопилот выключен");
    expect(screen.getByTestId("subscription-status-end").textContent).toBe("Подписка активна до 14.01");
    expect(screen.getByTestId("autopilot-dot").getAttribute("data-on")).toBe("false");
    expect(screen.queryByTestId("subscription-status-subscribe")).toBeNull();
  });

  it("subscriber without a date: just «Подписка активна»", () => {
    show({ active: true, expiresAt: null });
    expect(screen.getByTestId("subscription-status-end").textContent).toBe("Подписка активна");
  });

  it("subscriber with autopilot on: green lamp, tap opens the media plan", () => {
    const onOpenAutopilot = vi.fn();
    show({ active: true, autopilotOn: true, onOpenAutopilot });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Автопилот включён");
    expect(screen.getByTestId("autopilot-dot").getAttribute("data-on")).toBe("true");
    fireEvent.click(screen.getByTestId("subscription-status"));
    expect(onOpenAutopilot).toHaveBeenCalledTimes(1);
  });

  it("compact header chip: unpaid opens billing, paid shows autopilot", () => {
    const onSubscribe = show({ active: false, compact: true });
    expect(screen.getByTestId("subscription-status-compact").textContent).toBe("Подписка не оплачена");
    fireEvent.click(screen.getByTestId("subscription-status-compact"));
    expect(onSubscribe).toHaveBeenCalledTimes(1);
    cleanup();
    show({ active: true, autopilotOn: true, compact: true, onOpenAutopilot: () => undefined });
    expect(screen.getByTestId("subscription-status-compact").textContent).toBe("Автопилот включён");
  });

  it("never says «тариф»", () => {
    show({ active: false });
    expect(document.body.textContent ?? "").not.toMatch(/тариф/i);
  });

  it("free: «Подписка не оплачена» and the «Оформить» button opens billing", () => {
    const onSubscribe = show({ active: false });
    expect(screen.getByTestId("subscription-status-text").textContent).toBe("Подписка не оплачена");
    fireEvent.click(screen.getByTestId("subscription-status-subscribe"));
    expect(onSubscribe).toHaveBeenCalledTimes(1);
  });
});
