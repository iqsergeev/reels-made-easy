import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  isMaintenanceExemptPath,
  parseMaintenanceStatus,
  shouldRegisterServiceWorker,
  shouldShowMaintenance,
} from "@/lib/maintenance";

describe("режим обслуживания", () => {
  it("разбирает флаг, мусор - выключено", () => {
    expect(parseMaintenanceStatus({ enabled: true, message: "  Скоро  " })).toEqual({
      enabled: true,
      message: "Скоро",
    });
    expect(parseMaintenanceStatus({ enabled: "true" }).enabled).toBe(true);
    expect(parseMaintenanceStatus({ enabled: "yes" }).enabled).toBe(false);
    expect(parseMaintenanceStatus(null)).toEqual({ enabled: false, message: null });
    expect(parseMaintenanceStatus({ enabled: true, message: "   " }).message).toBeNull();
  });

  it("вход и админ-панель открыты, остальное закрыто", () => {
    expect(isMaintenanceExemptPath("/login")).toBe(true);
    expect(isMaintenanceExemptPath("/reset-password")).toBe(true);
    expect(isMaintenanceExemptPath("/admin")).toBe(true);
    expect(isMaintenanceExemptPath("/admin/")).toBe(true);
    expect(isMaintenanceExemptPath("/")).toBe(false);
    expect(isMaintenanceExemptPath("/cabinet")).toBe(false);
    expect(isMaintenanceExemptPath("/loginx")).toBe(false);
  });

  it("админ видит сайт, остальные - экран обслуживания", () => {
    expect(shouldShowMaintenance({ enabled: true, isAdmin: false, pathname: "/cabinet" })).toBe(true);
    expect(shouldShowMaintenance({ enabled: true, isAdmin: true, pathname: "/cabinet" })).toBe(false);
    expect(shouldShowMaintenance({ enabled: true, isAdmin: false, pathname: "/login" })).toBe(false);
    expect(shouldShowMaintenance({ enabled: false, isAdmin: false, pathname: "/" })).toBe(false);
  });

  it("service worker только на боевом домене и в production", () => {
    expect(shouldRegisterServiceWorker({ prod: true, hostname: "xreels.one" })).toBe(true);
    expect(shouldRegisterServiceWorker({ prod: false, hostname: "xreels.one" })).toBe(false);
    for (const h of ["xreels.fun", "www.xreels.fun", "app.xreels.fun"]) {
      expect(shouldRegisterServiceWorker({ prod: true, hostname: h })).toBe(true);
    }
    expect(shouldRegisterServiceWorker({ prod: true, hostname: "localhost" })).toBe(false);
    expect(shouldRegisterServiceWorker({ prod: true, hostname: "id-preview--x.lovable.app" })).toBe(
      false,
    );
  });
});

describe("статическая заглушка и service worker", () => {
  const html = readFileSync("public/offline.html", "utf8");
  const sw = readFileSync("public/sw.js", "utf8");

  it("offline.html: бренд, текст, кнопка, без масштабирования, без длинного тире", () => {
    expect(html).toContain("xReels.");
    expect(html).toContain("Сайт временно недоступен, скоро вернёмся");
    expect(html).toContain("Обновить");
    expect(html).toContain("maximum-scale=1, user-scalable=no");
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).not.toContain("—");
    expect(html).not.toMatch(/<script/i);
  });

  it("sw.js кэширует только заглушку и иконку, навигацию - только при сбое сети", () => {
    expect(sw).toContain('"/offline.html"');
    expect(sw).toContain('request.mode !== "navigate"');
    expect(sw).toContain("fetch(request).catch(");
    expect(sw).not.toContain("cache.put");
  });
});
