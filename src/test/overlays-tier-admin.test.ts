import { describe, expect, it } from "vitest";
import { computeOverlayUpsellStatus, resolveUserOverlayTier } from "@/lib/overlays.server";

function fakeDb(tables: Record<string, unknown>) {
  const q = (t: string) => {
    const b: any = { select: () => b, eq: () => b, order: () => b, limit: () => b, maybeSingle: async () => ({ data: tables[t] ?? null, error: null }) };
    return b;
  };
  return { from: q } as any;
}

describe("подложки: админ и подписка без демо-лимита 5", () => {
  const future = new Date(Date.now() + 86400000 * 30).toISOString();
  it("админ получает безлимит", async () => {
    const tier = await resolveUserOverlayTier(fakeDb({ user_features: { is_admin: true } }), "u");
    expect(tier).toBe("full");
    expect(computeOverlayUpsellStatus({ tier, uploadsCount: 5, autogenToday: 0, autopilotOn: false }).uploadsLimit).toBeNull();
  });
  it("активная подписка не упирается в 5 из 5", async () => {
    const tier = await resolveUserOverlayTier(fakeDb({ profiles: { subscription_status: "active", subscription_expires_at: future } }), "u");
    expect(tier).not.toBe("free");
    expect(computeOverlayUpsellStatus({ tier, uploadsCount: 5, autogenToday: 0, autopilotOn: false }).uploadsLeft).toBeNull();
  });
  it("без подписки - демо", async () => {
    expect(await resolveUserOverlayTier(fakeDb({}), "u")).toBe("free");
  });
});
