import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SubscriptionScreen } from "@/components/cabinet/SubscriptionScreen";
import { LangProvider } from "@/lib/i18n";

const { invoice, availability, checkout, navigate } = vi.hoisted(() => ({
  invoice: vi.fn(),
  availability: vi.fn(),
  checkout: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@/lib/verified-backings-checkout.functions", () => ({
  getVerifiedBackingsCheckoutAvailability: availability,
  startVerifiedBackingsCheckout: checkout,
}));
vi.mock("@/lib/verified-backings-redirect", async (original) => {
  const real = await original<typeof import("@/lib/verified-backings-redirect")>();
  return { navigateToVerifiedLavaCheckout: (url: string) => real.navigateToVerifiedLavaCheckout(url, navigate) };
});
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => ({
    inputValidator: (validate: (raw: unknown) => unknown) => ({
      handler: (handler: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) => handler({ data: validate(data) }),
    }),
  }),
}));
vi.mock("@/lib/lava-invoice.server", () => ({ createLavaInvoiceRequest: invoice }));
import { createLavaInvoice } from "@/lib/lava.functions";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function catalog(plan: "demo" | "active", lang: "ru" | "en" = "ru", email: string | null = "qa@example.test") {
  render(<LangProvider initialLang={lang} initialSource="saved"><SubscriptionScreen
     plan={plan} onRenew={vi.fn()} email={email} total={5}
     renewing subscriptionExpiresAt="2026-12-20T00:00:00Z" now={new Date("2026-12-18T00:00:00Z")}
  /></LangProvider>);
}

describe("basic launch catalog without legacy purchase", () => {
  it("has one truthful baseline and a locked full offer, not an old checkout", async () => {
    availability.mockResolvedValue({ available: false });
    catalog("demo");
    await waitFor(() => expect(availability).toHaveBeenCalledExactlyOnceWith({ data: { locale: "ru" } }));
    const root = screen.getByTestId("subscription-screen");
    const basic = screen.getByTestId("launch-plan-backings");
    expect(basic).toHaveTextContent(/Базовый.*1\s690.*подложкой.*Яппинг.*фронтальной.*Мой контент/i);
    const full = screen.getByTestId("launch-plan-full");
    expect(full).toHaveTextContent(/Чуть позже.*4\s990/);
    expect(within(full).queryByRole("button")).toBeNull();
    expect(within(root).queryByRole("button")).toBeNull();
    expect(root).not.toHaveTextContent(/1\s590/);
  });

  it("continues showing an active subscriber's expiry without offering a duplicate invoice", () => {
    catalog("active");
    expect(screen.getByTestId("subscription-screen")).toHaveTextContent("Подписка активна");
    expect(screen.getByTestId("subscription-screen")).toHaveTextContent(/20 декабря 2026/);
    expect(screen.queryByRole("button", { name: "Продлить" })).toBeNull();
    expect(availability).not.toHaveBeenCalled();
  });

  it.each([["en", "qa@example.test"], ["ru", null]] as const)(
    "does not check availability or issue a charge without a signed-in Russian cabinet",
    (lang, email) => {
      catalog("demo", lang, email);
      expect(availability).not.toHaveBeenCalled();
      expect(checkout).not.toHaveBeenCalled();
    },
  );

  it("requires renewal consent, guards double-click while busy, and uses only the approved merchant link", async () => {
    availability.mockResolvedValue({ available: true });
    type Approved = { ok: true; paymentUrl: string };
    let resolve!: (result: Approved) => void;
    const payment = new Promise<Approved>((done) => { resolve = done; });
    checkout.mockReturnValue(payment);
    catalog("demo");

    const button = await screen.findByRole("button", { name: "Перейти к оплате" });
    expect(button).toBeDisabled();
    expect(checkout).not.toHaveBeenCalled();
    expect(within(screen.getByTestId("launch-plan-full")).queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /автоматическое продление/ }));
    expect(button).toBeEnabled();
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(checkout).toHaveBeenCalledExactlyOnceWith({ data: {
      locale: "ru", recurringConsent: "basic-rub-1690-monthly-v1",
    } });
    await act(() => { resolve({ ok: true, paymentUrl: "https://app.lava.top/pay/fixture" }); });
    expect(navigate).toHaveBeenCalledExactlyOnceWith("https://app.lava.top/pay/fixture");
    expect(button).toBeDisabled();
  });

  it.each(["timeout", "pending", "lookalike", "closed"])(
    "does not retry or redirect on %s", async (outcome) => {
      availability.mockResolvedValue({ available: true });
      if (outcome === "timeout") checkout.mockRejectedValue(new Error("mock transport timeout"));
      else if (outcome === "lookalike") checkout.mockResolvedValue({ ok: true, paymentUrl: "https://app.lava.top.fake.test/" });
      else checkout.mockResolvedValue({ ok: false, error: outcome });
      catalog("demo");
      const button = await screen.findByRole("button", { name: "Перейти к оплате" });
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(button);
      expect(await screen.findByRole("alert")).toHaveTextContent(outcome === "closed" ? /недоступно/ : /Не удалось подтвердить/);
      fireEvent.click(button);
      expect(button).toBeDisabled();
      expect(checkout).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it("rejects retired monthly checkout before contacting the provider", async () => {
    await expect(createLavaInvoice({ data: { email: "qa@example.test", name: "QA", origin: "https://xreels.one", method: "card_ru", kind: "subscription" } }))
      .resolves.toMatchObject({ ok: false });
    expect(invoice).not.toHaveBeenCalled();
  });
});
