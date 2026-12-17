import { afterEach, describe, expect, it, vi } from "vitest";
import { createLavaInvoice } from "@/lib/lava.functions";
import { getMyCredits } from "@/lib/credits.functions";
import { startAddonCheckout } from "@/lib/account-addons.functions";

const mock = vi.hoisted(() => ({
  decision: vi.fn(),
  invoice: vi.fn(),
  legacyCredits: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: (f: unknown) => f,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/billing-v2-release.server", () => ({ resolveAppBillingRelease: mock.decision }));
vi.mock("@/lib/lava-invoice.server", () => ({ createLavaInvoiceRequest: mock.invoice }));
vi.mock("@/lib/credits.server", () => ({ ensureUserCredits: mock.legacyCredits }));

const userId = "86349819-d133-4386-9cbf-8037030bfe75";
const context = { userId };
const data = {
  email: "fixture@example.invalid",
  name: "Fixture",
  origin: "https://stage.invalid",
  method: "card_ru",
  kind: "subscription",
};
const credits = getMyCredits as unknown as (arg: { context: typeof context }) => Promise<unknown>;
const invoice = createLavaInvoice as unknown as (arg: { data: typeof data }) => Promise<unknown>;
const addon = startAddonCheckout as unknown as (arg: {
  context: typeof context;
}) => Promise<unknown>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("existing application entry points are guarded only in explicit sandbox", () => {
  it("keeps live checkout and credit logic unchanged when sandbox is off", async () => {
    vi.stubEnv("LAVA_API_KEY", "dummy-not-sent");
    vi.stubEnv("XREELS_BILLING_V2_RELEASE_MODE", "live");
    mock.invoice.mockResolvedValue({
      ok: true,
      paymentUrl: "https://stage.invalid/mock",
      attempt: 1,
    });
    mock.legacyCredits.mockResolvedValue({ balance: 100, allowance: 100, periodEnd: "" });
    await expect(invoice({ data })).resolves.toMatchObject({ ok: true });
    await expect(credits({ context })).resolves.toMatchObject({
      ok: true,
      credits: { allowance: 100 },
    });
    expect(mock.decision).not.toHaveBeenCalled();
    expect(mock.invoice).toHaveBeenCalledTimes(1);
    expect(mock.legacyCredits).toHaveBeenCalledTimes(1);
  });

  it.each([{ kind: "v2", credits: null }, { kind: "unavailable" }])(
    "doesn't issue a legacy invoice, addon or credit package for guarded %j",
    async (decision) => {
      vi.stubEnv("LAVA_API_KEY", "dummy-not-sent");
      vi.stubEnv("XREELS_BILLING_V2_RELEASE_MODE", "sandbox");
      mock.decision.mockResolvedValue(decision);
      await expect(invoice({ data })).resolves.toMatchObject({ ok: false });
      await expect(addon({ context })).resolves.toMatchObject({ ok: false });
      await expect(credits({ context })).resolves.toEqual({ ok: false, hidden: true });
      expect(mock.invoice).not.toHaveBeenCalled();
      expect(mock.legacyCredits).not.toHaveBeenCalled();
    },
  );

  it("reads a full account from the verified v2 balance instead of granting a new 100-credit package", async () => {
    vi.stubEnv("XREELS_BILLING_V2_RELEASE_MODE", "sandbox");
    mock.decision.mockResolvedValue({
      kind: "v2",
      credits: { balance: 2499, allowance: 2500, periodEnd: "2026-07-01" },
    });
    await expect(credits({ context })).resolves.toMatchObject({
      ok: true,
      credits: { balance: 2499, allowance: 2500 },
    });
    expect(mock.legacyCredits).not.toHaveBeenCalled();
  });

  it("keeps confirmed legacy accounts and the unrelated one-off product on their old paths", async () => {
    vi.stubEnv("LAVA_API_KEY", "dummy-not-sent");
    vi.stubEnv("XREELS_BILLING_V2_RELEASE_MODE", "sandbox");
    mock.decision.mockResolvedValue({ kind: "legacy" });
    mock.invoice.mockResolvedValue({
      ok: true,
      paymentUrl: "https://stage.invalid/mock",
      attempt: 1,
    });
    mock.legacyCredits.mockResolvedValue({ balance: 22, allowance: 2500, periodEnd: "" });
    await expect(invoice({ data })).resolves.toMatchObject({ ok: true });
    await expect(credits({ context })).resolves.toMatchObject({
      ok: true,
      credits: { balance: 22 },
    });
    mock.decision.mockResolvedValue({ kind: "unavailable" });
    await expect(invoice({ data: { ...data, kind: "once" } })).resolves.toMatchObject({ ok: true });
    expect(mock.invoice).toHaveBeenCalledTimes(2);
  });
});
