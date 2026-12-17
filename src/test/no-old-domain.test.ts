import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDES } from "@/lib/guides-content";
import { OFERTA, OFERTA_EN, PRIVACY, PRIVACY_EN } from "@/lib/legal-content";
import { BRAND_SITE } from "@/lib/email-templates/brand";
import { SITE_URL } from "@/lib/telegram/format";
import { SITE_ORIGIN, siteUrl } from "@/lib/page-meta";
import { canonicalReferralLink, refCodeFromSearch } from "@/lib/referral";
import { isAllowedOrigin } from "@/lib/instagram-connect";
import { MCP_ORIGIN } from "@/lib/api-keys";
import { shouldRegisterServiceWorker } from "@/lib/maintenance";

const PUBLIC = "https://xreels.one";
const LEGACY_WEB = "https://xreels.fun";
const LEGACY_TRYGROW = "https://trygrowig.com";
const fromRoot = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("xReels public address and transport compatibility", () => {
  it("publishes articles and current public legal text under .one in both languages", () => {
    for (const item of [GUIDES.ru, GUIDES.en, OFERTA, OFERTA_EN, PRIVACY, PRIVACY_EN]) {
      const text = JSON.stringify(item);
      expect(text).not.toContain(new URL(LEGACY_WEB).hostname);
      expect(text).not.toContain(new URL(LEGACY_TRYGROW).hostname);
      expect(text).toContain("xreels.one");
    }
  });

  it("uses one canonical host for marketing metadata, email footer, new bot links and invites", () => {
    expect(SITE_ORIGIN).toBe(PUBLIC);
    expect(siteUrl("/privacy")).toBe(`${PUBLIC}/privacy`);
    expect(BRAND_SITE).toBe(PUBLIC);
    expect(SITE_URL).toBe(PUBLIC);
    expect(canonicalReferralLink("abcd1234")).toBe(`${PUBLIC}/?ref=abcd1234`);
    // Query parsing carries an existing invite across an path-and-query-preserving redirect.
    for (const origin of [LEGACY_WEB, LEGACY_TRYGROW, PUBLIC]) {
      expect(refCodeFromSearch(new URL("/?ref=abcd1234", origin).search)).toBe("abcd1234");
    }
  });

  it("has no obsolete absolute links in new crawler metadata or public example pages", () => {
    for (const path of ["public/robots.txt", "public/sitemap.xml", "public/llms.txt", "public/test-landing/index.html"]) {
      const body = fromRoot(path);
      expect(body).not.toContain(LEGACY_WEB);
      expect(body).not.toContain(LEGACY_TRYGROW);
      expect(body).toContain(PUBLIC);
    }
  });

  it("does not turn a canonical metadata change into an auth, MCP or installed PWA cutover", () => {
    for (const origin of [PUBLIC, "https://www.xreels.one", LEGACY_WEB, "https://app.xreels.fun", LEGACY_TRYGROW, "https://app.trygrowig.com"]) {
      expect(isAllowedOrigin(origin)).toBe(true);
    }
    expect(isAllowedOrigin("https://xreels.one.example.test")).toBe(false);
    expect(MCP_ORIGIN).toBe(LEGACY_WEB);
    for (const hostname of ["xreels.one", "www.xreels.one", "xreels.fun", "www.xreels.fun", "app.xreels.fun"]) {
      expect(shouldRegisterServiceWorker({ prod: true, hostname })).toBe(true);
    }
    expect(shouldRegisterServiceWorker({ prod: true, hostname: "trygrowig.com" })).toBe(false);
    const manifest = JSON.parse(fromRoot("public/site.webmanifest"));
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.every(({ src }: { src: string }) => src.startsWith("/") && !src.startsWith("//"))).toBe(true);
  });
});
