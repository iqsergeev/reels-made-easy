import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FAVICON_LINKS, FAVICON_VERSION } from "@/lib/favicon";

describe("favicon links", () => {
  it("points to the new icons with a cache-bust and has no old M favicon.png link", () => {
    expect(FAVICON_VERSION).toMatch(/^\d+$/);
    const hrefs = FAVICON_LINKS.map((l) => l.href);
    expect(hrefs.some((h) => h.startsWith("/favicon.ico?"))).toBe(true);
    expect(hrefs.some((h) => h.startsWith("/favicon.svg?"))).toBe(true);
    expect(hrefs.some((h) => h.startsWith("/favicon-32.png?"))).toBe(true);
    expect(hrefs.some((h) => h.startsWith("/apple-touch-icon.png?"))).toBe(true);
    expect(hrefs.some((h) => h.startsWith("/site.webmanifest?"))).toBe(true);
    expect(hrefs.every((h) => h.includes(`v=${FAVICON_VERSION}`))).toBe(true);
    expect(hrefs.some((h) => h.includes("favicon.png"))).toBe(false);
  });

  it("manifest: имя xReels, иконки с тем же cache-bust и отдельная maskable", () => {
    const m = JSON.parse(readFileSync("public/site.webmanifest", "utf8"));
    expect(m.name).toBe("xReels");
    expect(m.short_name).toBe("xReels");
    const srcs: string[] = m.icons.map((i: { src: string }) => i.src);
    expect(srcs.every((s) => s.includes(`v=${FAVICON_VERSION}`))).toBe(true);
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    expect(JSON.stringify(m)).not.toMatch(/Хитрые/);
  });
});
