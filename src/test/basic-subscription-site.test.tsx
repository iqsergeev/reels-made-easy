import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SubscriptionScreen } from "@/components/cabinet/SubscriptionScreen";
import { LangProvider } from "@/lib/i18n";

const invoice = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    inputValidator: (validate: (raw: unknown) => unknown) => ({
      handler: (handler: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) => handler({ data: validate(data) }),
    }),
  }),
}));
vi.mock("@/lib/lava-invoice.server", () => ({ createLavaInvoiceRequest: invoice }));
import { createLavaInvoice } from "@/lib/lava.functions";

afterEach(() => { cleanup(); invoice.mockReset(); });

function catalog(plan: "demo" | "active") {
  render(<LangProvider initialLang="ru" initialSource="saved"><SubscriptionScreen
     plan={plan} onRenew={vi.fn()} email="qa@example.test" total={5}
     renewing subscriptionExpiresAt="2026-12-20T00:00:00Z" now={new Date("2026-12-18T00:00:00Z")}
  /></LangProvider>);
}

describe("basic launch catalog without legacy purchase", () => {
  it("has one truthful baseline and a locked full offer, not an old checkout", () => {
    catalog("demo");
    const root = screen.getByTestId("subscription-screen");
    const basic = screen.getByTestId("launch-plan-backings");
    expect(basic).toHaveTextContent(/Базовый.*Хит продаж.*1\s690.*подложкой.*Яппинг.*телесуфлёром.*Мой контент/i);
    const full = screen.getByTestId("launch-plan-full");
    expect(full).toHaveTextContent(/Чуть позже.*4\s990/);
    expect(within(full).queryByRole("button")).toBeNull();
    expect(screen.getByTestId("launch-checkout-backings")).toHaveTextContent(/Оформить за 1\s690/);
    expect(root).not.toHaveTextContent(/1\s590/);
  });

  it("continues showing an active subscriber's expiry without offering a duplicate invoice", () => {
    catalog("active");
    expect(screen.getByTestId("subscription-screen")).toHaveTextContent("Подписка активна");
    expect(screen.getByTestId("subscription-screen")).toHaveTextContent(/20 декабря 2026/);
    expect(screen.queryByRole("button", { name: "Продлить" })).toBeNull();
  });

  it("rejects retired monthly checkout before contacting the provider", async () => {
    await expect(createLavaInvoice({ data: { email: "qa@example.test", name: "QA", origin: "https://xreels.one", method: "card_ru", kind: "subscription" } }))
      .resolves.toMatchObject({ ok: false });
    expect(invoice).not.toHaveBeenCalled();
  });
});
