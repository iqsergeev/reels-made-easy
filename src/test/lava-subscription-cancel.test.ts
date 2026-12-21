import { describe, expect, it, vi } from "vitest";
import {
  cancelLavaSubscriptionContract,
  cancelUserSubscriptionAutoRenew,
} from "@/lib/lava-subscription-cancel.server";

const contractId = "11111111-1111-4111-8111-111111111111";
const parentId = "22222222-2222-4222-8222-222222222222";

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

  it("treats invoice with subscriptionStatus CANCELLED as already cancelled", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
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

  it("returns manual fallback when lava_contract_id is missing (legacy payment)", async () => {
    const markCancelled = vi.fn();
    const res = await cancelUserSubscriptionAutoRenew(
      {
        userId: "user-1",
        email: "user@example.test",
        profile: {
          subscription_status: "active",
          subscription_expires_at: expiresAt,
          lava_contract_id: null,
        },
      },
      { apiKey: "lava-key", now, markCancelled, log: () => {} },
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
