import { describe, expect, it, vi } from "vitest";
import {
  cancelLavaSubscriptionContract,
  cancelUserSubscriptionAutoRenew,
} from "@/lib/lava-subscription-cancel.server";

const contractId = "11111111-1111-4111-8111-111111111111";
const parentId = "22222222-2222-4222-8222-222222222222";
const fallbackId = "33333333-3333-4333-8333-333333333333";
const addonId = "44444444-4444-4444-8444-444444444444";

describe("cancelLavaSubscriptionContract", () => {
  it("sends DELETE /api/v1/subscriptions with contractId and email", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: true, alreadyCancelled: false, contractId });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(
      `https://gate.lava.top/api/v1/subscriptions?contractId=${contractId}&email=user%40example.test`,
    );
    expect(init.method).toBe("DELETE");
    expect(init.headers["X-Api-Key"]).toBe("lava-key");
  });

  it("retries DELETE with parentInvoice.id when child contract returns 404", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ subscriptionStatus: "ACTIVE", parentInvoice: { id: parentId } }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: true, alreadyCancelled: false, contractId: parentId });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[1]![0]).toBe(`https://gate.lava.top/api/v1/invoices/${contractId}`);
    expect(fetcher.mock.calls[2]![0]).toContain(`contractId=${parentId}`);
  });

  it("treats invoice with subscriptionStatus CANCELLED as already cancelled (even after 400)", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("Already cancelled", { status: 400 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ subscriptionStatus: "CANCELLED" }), { status: 200 }),
      );

    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: true, alreadyCancelled: true, contractId });
  });

  it("retries DELETE with buyer.email from invoice when user paid with a different email", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            subscriptionStatus: "ACTIVE",
            buyer: { email: "payer@other.test" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: true, alreadyCancelled: false, contractId });
    expect(fetcher.mock.calls[2]![0]).toBe(
      `https://gate.lava.top/api/v1/subscriptions?contractId=${contractId}&email=payer%40other.test`,
    );
  });

  it("falls back to GET /api/v1/subscriptions?buyerEmail=... and skips add-on offers", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: addonId,
                subscriptionStatus: "ACTIVE",
                buyer: { email: "user@example.test" },
                product: { name: "xReels", offer: "Подключить аккаунт" },
              },
              {
                id: parentId,
                subscriptionStatus: "ACTIVE",
                buyer: { email: "user@example.test" },
                product: { name: "xReels", offer: "Полный доступ" },
              },
              {
                id: fallbackId,
                subscriptionStatus: "ACTIVE",
                buyer: { email: "other-user@example.test" },
                product: { name: "xReels", offer: "Полный доступ" },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId: null,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: true, alreadyCancelled: false, contractId: parentId });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]![0]).toBe(
      `https://gate.lava.top/api/v1/subscriptions?contractId=${parentId}&email=user%40example.test`,
    );
  });

  it("marks manual/synthetic contract with no active Lava subscription as already cancelled", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));

    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId: "f0010000-2026-4c22-a001-b4dece3e7432",
      email: "iqsergeev@gmail.com",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({
      ok: true,
      alreadyCancelled: true,
      contractId: "f0010000-2026-4c22-a001-b4dece3e7432",
    });
  });

  it("returns provider_error on 500 without falsely marking cancelled", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("Server error", { status: 500 }));
    const res = await cancelLavaSubscriptionContract({
      apiKey: "lava-key",
      contractId,
      email: "user@example.test",
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(res).toEqual({ ok: false, reason: "provider_error", status: 500 });
  });
});

describe("cancelUserSubscriptionAutoRenew", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const expiresAt = "2027-01-20T12:00:00Z";

  it("cancels in Lava.top and marks profile cancelled while keeping expiresAt", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const markCancelled = vi.fn().mockResolvedValue(true);
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "active",
          subscription_expires_at: expiresAt,
          lava_contract_id: contractId,
        },
      },
      {
        apiKey: "lava-key",
        now,
        fetcher: fetcher as unknown as typeof fetch,
        markCancelled,
        log: () => {},
      },
    );
    expect(res).toEqual({ ok: true, alreadyCancelled: false, expiresAt });
    expect(markCancelled).toHaveBeenCalledWith("user-1", "2026-12-21T12:00:00.000Z");
  });

  it("uses fallbackContractIds from verified_production_purchases when profile.lava_contract_id is null", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }));
    const markCancelled = vi.fn().mockResolvedValue(true);
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "active",
          subscription_expires_at: expiresAt,
          lava_contract_id: null,
        },
        fallbackContractIds: [fallbackId],
      },
      {
        apiKey: "lava-key",
        now,
        fetcher: fetcher as unknown as typeof fetch,
        markCancelled,
        log: () => {},
      },
    );
    expect(res).toEqual({ ok: true, alreadyCancelled: false, expiresAt });
    expect(fetcher.mock.calls[0]![0]).toContain(`contractId=${fallbackId}`);
    expect(markCancelled).toHaveBeenCalledWith("user-1", "2026-12-21T12:00:00.000Z");
  });

  it("returns manual fallback when Lava.top returns 503 and does not mark cancelled", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("Unavailable", { status: 503 }));
    const markCancelled = vi.fn();
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "active",
          subscription_expires_at: expiresAt,
          lava_contract_id: contractId,
        },
      },
      {
        apiKey: "lava-key",
        now,
        fetcher: fetcher as unknown as typeof fetch,
        markCancelled,
        log: () => {},
      },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fallback).toBe("manual");
      expect(res.error).toContain("письме с чеком");
    }
    expect(markCancelled).not.toHaveBeenCalled();
  });

  it("returns alreadyCancelled immediately when status is already cancelled", async () => {
    const markCancelled = vi.fn();
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "cancelled",
          subscription_expires_at: expiresAt,
          lava_contract_id: contractId,
        },
      },
      { apiKey: "lava-key", now, markCancelled, log: () => {} },
    );
    expect(res).toEqual({ ok: true, alreadyCancelled: true, expiresAt });
    expect(markCancelled).not.toHaveBeenCalled();
  });

  it("rejects users without an active subscription", async () => {
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "demo",
          subscription_expires_at: null,
          lava_contract_id: null,
        },
      },
      { apiKey: "lava-key", now, markCancelled: vi.fn(), log: () => {} },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.fallback).toBe("none");
  });
});
