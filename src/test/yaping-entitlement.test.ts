import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { readYapingEntitlement, resolveVerifiedProductionOffer, verifiedProductionOffer } from "@/lib/yaping-entitlement.server";

const USER = "00000000-0000-0000-0000-000000000001";
const OFFER_BACKINGS = "00000000-0000-0000-0000-000000000002";
const OFFER_FULL = "00000000-0000-0000-0000-000000000003";
const CONTRACT = "00000000-0000-0000-0000-000000000004";
const OTHER = "00000000-0000-0000-0000-000000000005";
const profile = { subscription_status: "active", subscription_expires_at: "2027-01-17T00:00:00Z", lava_contract_id: CONTRACT };
const purchase = { user_id: USER, contract_id: CONTRACT, provider: "lava", offer_id: OFFER_BACKINGS };
const now = Date.parse("2026-12-17T17:00:00Z");
const offers = { backings: OFFER_BACKINGS, full: OFFER_FULL };

const make = () => ({
  enabled: true,
  pilotEnabled: false,
  now,
  offers,
  isAdmin: vi.fn(async () => false),
  loadProfile: vi.fn(async () => profile),
  loadPurchase: vi.fn(async () => purchase),
});

describe("Яппинг: подтверждённая подписка", () => {
  it("открывает Яппинг у «Подложек» и у полного доступа", async () => {
    expect(await readYapingEntitlement(USER, make())).toEqual({ allowed: true, verifiedOffer: "backings" });
    expect(await readYapingEntitlement(USER, { ...make(), loadPurchase: async () => ({ ...purchase, offer_id: OFFER_FULL }) }))
      .toEqual({ allowed: true, verifiedOffer: "full" });
  });

  it("определяет Фулл/Подложки независимо от выключенного Яппинга и не делает админ-проверку", async () => {
    const deps = { ...make(), enabled: false };
    expect(await readYapingEntitlement(USER, deps)).toEqual({ allowed: false, verifiedOffer: "backings" });
    expect(await resolveVerifiedProductionOffer(USER, deps)).toBe("backings");
    expect(deps.isAdmin).not.toHaveBeenCalled();
  });

  it("действующая старая оплата без проверенной новой покупки не даёт доступ", async () => {
    expect(await readYapingEntitlement(USER, { ...make(), loadPurchase: async () => null }))
      .toEqual({ allowed: false, verifiedOffer: null });
  });

  it("старый админ-пилот не открывает Яппинг подписчикам, если запуск не разрешён", async () => {
    const deps = { ...make(), enabled: false, pilotEnabled: true };
    expect(await readYapingEntitlement(USER, deps)).toEqual({ allowed: false, verifiedOffer: "backings" });
    expect(await readYapingEntitlement(USER, { ...deps, isAdmin: async () => true }))
      .toEqual({ allowed: true, verifiedOffer: "backings" });
  });

  it("доверяет только своему последнему контракту с правильным оффером", () => {
    for (const row of [null, { ...purchase, user_id: OTHER }, { ...purchase, contract_id: OTHER },
      { ...purchase, offer_id: OTHER }, { ...purchase, provider: "unknown" }, { ...purchase, offer_id: "1690" }]) {
      expect(verifiedProductionOffer(USER, profile, row, offers, now)).toBeNull();
    }
    expect(verifiedProductionOffer(USER, profile, purchase, { backings: OFFER_BACKINGS, full: OFFER_BACKINGS }, now)).toBeNull();
  });

  it("не открывает отменённую/истёкшую подписку и не смотрит старый счёт", async () => {
    for (const candidate of [{ ...profile, subscription_status: "cancelled" }, { ...profile, subscription_expires_at: "2026-12-16T00:00:00Z" }]) {
      const deps = { ...make(), loadProfile: vi.fn(async () => candidate) };
      expect(await readYapingEntitlement(USER, deps)).toEqual({ allowed: false, verifiedOffer: null });
      expect(deps.loadPurchase).not.toHaveBeenCalled();
    }
  });

  it("отсутствие оффера, миграции или базы не выдаёт доступ", async () => {
    const unconfigured = { ...make(), offers: {} };
    expect(await readYapingEntitlement(USER, unconfigured)).toEqual({ allowed: false, verifiedOffer: null });
    expect(unconfigured.loadProfile).not.toHaveBeenCalled();
    expect(await readYapingEntitlement(USER, { ...make(), loadPurchase: async () => { throw new Error("DB"); } }))
      .toEqual({ allowed: false, verifiedOffer: null });
  });

  it("при сбое проверки не считает базовую покупку старой полной подпиской", async () => {
    const broken = { ...make(), loadPurchase: async () => { throw new Error("DB"); } };
    await expect(resolveVerifiedProductionOffer(USER, broken, true)).rejects.toThrow("DB");
    await expect(resolveVerifiedProductionOffer(USER, make(), true)).resolves.toBe("backings");
    await expect(resolveVerifiedProductionOffer(USER, { ...make(), loadPurchase: async () => null }, true)).resolves.toBeNull();
  });

  it("проверяет право на полные продукты до постановки нарезки в очередь", () => {
    const route = readFileSync("src/lib/video-cuts.functions.ts", "utf8").split("export const startVideoCut")[1] ?? "";
    const gate = route.indexOf("canUseLegacyProduction(context.userId)");
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(route.indexOf('.from("video_cut_jobs")'));
    const endpoint = readFileSync("src/lib/yaping-entitlement.functions.ts", "utf8");
    expect(endpoint).toContain("canUseLegacyProduction(context.userId)");
  });

  it("не принимает покупку или пользователя из браузера", () => {
    const sql = readFileSync("drizzle/migrations/0098_verified_production_purchases.sql", "utf8");
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON TABLE .* FROM PUBLIC, anon, authenticated/);
    const source = readFileSync("src/lib/yaping-entitlement.functions.ts", "utf8");
    expect(source).toContain("readYapingEntitlement(context.userId)");
    expect(source).not.toMatch(/inputValidator|\.insert\(/);
  });

  it("сервер открывает форматы с кредитами только админу и подтверждённому «Полному доступу»", () => {
    const launch = readFileSync("src/lib/production-launch.server.ts", "utf8");
    expect(launch).toContain('=== "full"');
    const carousel = readFileSync("src/lib/carousel.functions.ts", "utf8");
    expect(carousel.match(/canUseLegacyProduction\(context\.userId\)/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cabinet).toContain('ownProductionEntitlement.verifiedOffer === "full"');
    expect(cabinet).toContain("<ProductionCreditsDialog");
  });
});
