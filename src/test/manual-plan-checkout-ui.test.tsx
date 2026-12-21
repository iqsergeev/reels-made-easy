import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";

const getManualPlans = vi.hoisted(() => vi.fn());
const createManualPlanInvoice = vi.hoisted(() => vi.fn());
const cancelSubscriptionAutoRenew = vi.hoisted(() => vi.fn());
vi.mock("@/lib/manual-plans.functions", () => ({
  getManualPlans,
  createManualPlanInvoice,
  cancelSubscriptionAutoRenew,
}));

import { SubscriptionScreen } from "@/components/cabinet/SubscriptionScreen";

afterEach(() => {
  cleanup();
  getManualPlans.mockReset();
  createManualPlanInvoice.mockReset();
  cancelSubscriptionAutoRenew.mockReset();
});

function renderCatalog(email: string | null = "buyer@example.test") {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SubscriptionScreen plan="demo" onRenew={vi.fn()} email={email} total={5} />
    </LangProvider>,
  );
}

describe("launch plan checkout buttons", () => {
  it("creates an invoice for Basic and redirects to the payment URL", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: true });
    createManualPlanInvoice.mockResolvedValue({ ok: true, paymentUrl: "https://pay.example.test/basic" });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        origin: "https://xreels.one",
        href: "https://xreels.one/cabinet",
        assign: vi.fn(),
      },
    });
    renderCatalog();
    const button = await screen.findByTestId("launch-checkout-backings");
    fireEvent.click(button);
    await waitFor(() => expect(createManualPlanInvoice).toHaveBeenCalledOnce());
    expect(createManualPlanInvoice).toHaveBeenCalledWith({
      data: { plan: "backings", origin: "https://xreels.one" },
    });
    expect(window.location.assign).toHaveBeenCalledWith("https://pay.example.test/basic");
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.body.innerHTML).not.toContain("app.lava.top/products");
  });

  it("creates an invoice for Full access", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: true });
    createManualPlanInvoice.mockResolvedValue({ ok: true, paymentUrl: "https://pay.example.test/full" });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        origin: "https://xreels.one",
        href: "https://xreels.one/cabinet",
        assign: vi.fn(),
      },
    });
    renderCatalog();
    fireEvent.click(await screen.findByTestId("launch-checkout-full"));
    await waitFor(() => expect(createManualPlanInvoice).toHaveBeenCalledOnce());
    expect(createManualPlanInvoice).toHaveBeenCalledWith({
      data: { plan: "full", origin: "https://xreels.one" },
    });
    expect(window.location.assign).toHaveBeenCalledWith("https://pay.example.test/full");
  });

  it("shows an error and stays on the page when invoice creation fails", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: false });
    createManualPlanInvoice.mockResolvedValue({ ok: false, error: "Не удалось создать оплату, попробуй ещё раз" });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        origin: "https://xreels.one",
        href: "https://xreels.one/cabinet",
        assign: vi.fn(),
      },
    });
    renderCatalog();
    fireEvent.click(await screen.findByTestId("launch-checkout-backings"));
    expect(await screen.findByTestId("launch-checkout-error")).toHaveTextContent(
      "Не удалось создать оплату, попробуй ещё раз",
    );
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(window.location.href).toBe("https://xreels.one/cabinet");
  });

  it("asks to reload when the signed-in email is missing", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: true });
    renderCatalog(null);
    fireEvent.click(await screen.findByTestId("launch-checkout-backings"));
    expect(await screen.findByTestId("launch-checkout-error")).toHaveTextContent(
      "Не видим почту аккаунта",
    );
    expect(createManualPlanInvoice).not.toHaveBeenCalled();
  });

  it("shows the Basic checkout button before the catalog request finishes", () => {
    getManualPlans.mockReturnValue(new Promise(() => {}));
    renderCatalog();
    expect(screen.getByTestId("launch-checkout-backings")).toHaveTextContent("Оформить за 1 690 ₽/мес");
    expect(screen.queryByTestId("launch-checkout-full")).toBeNull();
  });

  it("keeps the email payment restriction and shows the error next to the button", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: true });
    createManualPlanInvoice.mockResolvedValue({
      ok: false,
      error: "С этой почтой оплатить нельзя. Укажи другую почту.",
    });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { origin: "https://xreels.one", href: "https://xreels.one/cabinet", assign: vi.fn() },
    });
    renderCatalog("owner@example.test");
    fireEvent.click(await screen.findByTestId("launch-checkout-backings"));
    expect(await screen.findByTestId("launch-checkout-error")).toHaveTextContent(
      "С этой почтой оплатить нельзя. Укажи другую почту.",
    );
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(window.location.href).toBe("https://xreels.one/cabinet");
  });
});

describe("auto-renew notice, optional checkbox and cancellation in cabinet", () => {
  it("shows auto-renew warning and no fake checkbox when oneTime offers are unavailable", async () => {
    getManualPlans.mockResolvedValue({ backings: true, full: true });
    renderCatalog();
    const notice = await screen.findByTestId("launch-autorenew-notice-backings");
    expect(notice.textContent).toContain("Подписка продлевается автоматически раз в месяц");
    expect(notice.textContent).not.toMatch(/тариф/i);
    expect(screen.queryByTestId("launch-autorenew-toggle-backings")).toBeNull();
  });

  it("shows honest auto-renew checkbox when oneTime offer is available and passes autoRenew: false", async () => {
    getManualPlans.mockResolvedValue({
      backings: true,
      full: true,
      oneTime: { backings: true, full: false },
    });
    createManualPlanInvoice.mockResolvedValue({ ok: true, paymentUrl: "https://pay.example.test/onetime" });
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { origin: "https://xreels.one", href: "https://xreels.one/cabinet", assign: vi.fn() },
    });
    renderCatalog();
    const toggle = await screen.findByTestId("launch-autorenew-toggle-backings");
    expect((toggle as HTMLInputElement).checked).toBe(true);
    fireEvent.click(toggle);
    expect((toggle as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId("launch-autorenew-hint-backings").textContent).toContain("Разовая оплата");
    fireEvent.click(screen.getByTestId("launch-checkout-backings"));
    await waitFor(() => expect(createManualPlanInvoice).toHaveBeenCalledOnce());
    expect(createManualPlanInvoice).toHaveBeenCalledWith({
      data: { plan: "backings", origin: "https://xreels.one", autoRenew: false },
    });
  });

  it("allows an active subscriber to cancel auto-renew with confirmation", async () => {
    cancelSubscriptionAutoRenew.mockResolvedValue({
      ok: true,
      alreadyCancelled: false,
      expiresAt: "2027-01-20T12:00:00Z",
    });
    const onCancelled = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SubscriptionScreen
          plan="active"
          subscriptionExpiresAt="2027-01-20T12:00:00Z"
          onAutoRenewCancelled={onCancelled}
          onRenew={vi.fn()}
          email="buyer@example.test"
          total={5}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("cancel-autorenew-btn"));
    expect(screen.getByTestId("cancel-autorenew-confirm")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("cancel-autorenew-confirm-yes"));
    await waitFor(() => expect(cancelSubscriptionAutoRenew).toHaveBeenCalledOnce());
    expect(await screen.findByTestId("autorenew-cancelled-note")).toHaveTextContent(
      "Автопродление отключено - оплаченный доступ сохранится до конца текущего периода.",
    );
    expect(onCancelled).toHaveBeenCalledOnce();
  });

  it("shows a clear fallback message when auto-renew cancellation fails", async () => {
    cancelSubscriptionAutoRenew.mockResolvedValue({
      ok: false,
      fallback: "manual",
      error: "Не получилось отключить автопродление автоматически. Отмени по ссылке в письме с чеком.",
    });
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SubscriptionScreen
          plan="active"
          subscriptionExpiresAt="2027-01-20T12:00:00Z"
          onRenew={vi.fn()}
          email="buyer@example.test"
          total={5}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("cancel-autorenew-btn"));
    fireEvent.click(screen.getByTestId("cancel-autorenew-confirm-yes"));
    expect(await screen.findByTestId("cancel-autorenew-error")).toHaveTextContent("письме с чеком");
  });
});
