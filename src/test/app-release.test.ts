import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_RELEASE_PATH,
  COMPILED_APP_VERSION,
  COMPILED_BUILD_ID,
  appReleaseRetryDelay,
  deployedAppReleaseResponse,
  fetchAppRelease,
  isNewDeployedBuild,
  isNewerAppRelease,
  parseAppRelease,
} from "@/lib/app-release";

const origin = "https://example.test";
const url = origin + APP_RELEASE_PATH;
const body = { schema: 2, version: "1.495", buildId: "abc123-m1x2" };
afterEach(() => vi.unstubAllGlobals());

describe("xReels release check", () => {
  it("orders release tuples without treating them as floats and supports normalized patch zero", () => {
    expect(isNewerAppRelease("1.9", "1.10")).toBe(true);
    expect(isNewerAppRelease("1.494", "1.494.0")).toBe(false);
    expect(isNewerAppRelease("1.494.0", "1.494.1")).toBe(true);
    expect(isNewerAppRelease("1.494", "1.493.99")).toBe(false);
    expect(isNewerAppRelease("1.494", "2.1-beta.0")).toBe(false);
  });

  it("detects a new deploy by build ID even when the release number did not change", () => {
    const installed = { version: "1.591", buildId: "aaa-1" };
    expect(isNewDeployedBuild(installed, { version: "1.591", buildId: "bbb-2" })).toBe(true);
    expect(isNewDeployedBuild(installed, { version: "1.592", buildId: "bbb-2" })).toBe(true);
    expect(isNewDeployedBuild(installed, { version: "1.591", buildId: "aaa-1" })).toBe(false);
    expect(isNewDeployedBuild(installed, { version: "1.590", buildId: "old-0" })).toBe(false);
    expect(isNewDeployedBuild(installed, null)).toBe(false);
    expect(isNewDeployedBuild({ version: "1.591", buildId: "dev" }, { version: "1.591", buildId: "x" })).toBe(false);
  });

  it("only accepts the exact schema and rejects arbitrary response content", () => {
    expect(parseAppRelease(body)).toStrictEqual({ version: "1.495", buildId: "abc123-m1x2" });
    for (const payload of [null, [], {}, "2.0", { schema: 1, version: "2.0" }, { ...body, schema: 1 },
      { ...body, buildId: "" }, { ...body, buildId: "a b" }, { ...body, version: 2 }, { ...body, href: "/" },
      { ...body, version: "0999.1" }]) {
      expect(parseAppRelease(payload)).toBeNull();
    }
  });

  it("serves the bundle version and build ID, with no browser/CDN cache", async () => {
    const response = deployedAppReleaseResponse();
    expect(await response.json()).toStrictEqual({ schema: 2, version: COMPILED_APP_VERSION, buildId: COMPILED_BUILD_ID });
    expect(response.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate, max-age=0");
    expect(response.headers.get("cdn-cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("polls on a minute interval and backs off to five minutes", () => {
    expect([0, 1, 2, 3, 4, 5, 120].map(appReleaseRetryDelay)).toStrictEqual([60_000, 30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
  });

  it("fetches only the known same-origin path without credentials, redirects or cache", async () => {
    const signal = new AbortController().signal;
    const fetch = vi.fn(async () => ({ ok: true, url, redirected: false, headers: new Headers({ "content-type": "application/json; charset=utf-8" }), json: async () => body }));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchAppRelease(origin, signal)).toStrictEqual({ version: "1.495", buildId: "abc123-m1x2" });
    expect(fetch).toHaveBeenCalledWith(url, { cache: "no-store", credentials: "omit", mode: "same-origin", redirect: "error", referrerPolicy: "no-referrer", headers: { Accept: "application/json" }, signal });
  });

  it("ignores errors, unexpected paths, redirects, HTML and invalid JSON", async () => {
    const signal = new AbortController().signal;
    const good = { ok: true, url, redirected: false, headers: new Headers({ "content-type": "application/json" }), json: async () => body };
    for (const response of [{ ...good, ok: false }, { ...good, redirected: true }, { ...good, url: origin + "/login" }, { ...good, headers: new Headers({ "content-type": "text/html" }) }, { ...good, json: async () => { throw new SyntaxError(); } }]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      expect(await fetchAppRelease(origin, signal)).toBeNull();
    }
  });
});
