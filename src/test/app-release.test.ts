import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_RELEASE_PATH,
  COMPILED_APP_VERSION,
  appReleaseRetryDelay,
  deployedAppReleaseResponse,
  fetchAppRelease,
  isNewerAppRelease,
  parseAppRelease,
} from "@/lib/app-release";

const origin = "https://example.test";
const url = `${origin}${APP_RELEASE_PATH}`;
afterEach(() => vi.unstubAllGlobals());

describe("xReels release check", () => {
  it("orders release tuples without treating them as floats and supports normalized patch zero", () => {
    expect(isNewerAppRelease("1.9", "1.10")).toBe(true);
    expect(isNewerAppRelease("1.494", "1.494.0")).toBe(false);
    expect(isNewerAppRelease("1.494.0", "1.494.1")).toBe(true);
    expect(isNewerAppRelease("1.494", "1.493.99")).toBe(false);
    expect(isNewerAppRelease("1.494", "2.1")).toBe(true);
    expect(isNewerAppRelease("1.494", "2.1-beta.0")).toBe(false);
    expect(isNewerAppRelease("1.01", "2.1")).toBe(false);
  });

  it("only accepts the exact version schema and rejects arbitrary response content", () => {
    expect(parseAppRelease({ schema: 1, version: "2.0" })).toBe("2.0");
    for (const payload of [null, [], {}, "2.0", { schema: "1", version: "2.0" },
      { schema: 2, version: "2.0" }, { schema: 1, version: 2 }, { schema: 1, version: "2.0", href: "/" },
      { schema: 1, version: "0999.1" }, { schema: 1, version: "1.2\nextra" }]) {
      expect(parseAppRelease(payload)).toBeNull();
    }
  });

  it("serves the bundle version, with no browser/CDN cache", async () => {
    const response = deployedAppReleaseResponse();
    expect(await response.json()).toStrictEqual({ schema: 1, version: COMPILED_APP_VERSION });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("cdn-cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("polls successfully on a minute interval and backs off to five minutes", () => {
    expect([0, 1, 2, 3, 4, 5, 120].map(appReleaseRetryDelay)).toStrictEqual([60_000, 30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
  });

  it("fetches only the known same-origin path without credentials, redirects or cache", async () => {
    const signal = new AbortController().signal;
    const fetch = vi.fn(async () => ({ ok: true, url, redirected: false, headers: new Headers({ "content-type": "application/json; charset=utf-8" }), json: async () => ({schema: 1, version: "1.495"}) }));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchAppRelease(origin, signal)).toBe("1.495");
    expect(fetch).toHaveBeenCalledWith(url, { cache: "no-store", credentials: "omit", mode: "same-origin", redirect: "error", referrerPolicy: "no-referrer", headers: {Accept: "application/json"}, signal });
  });

  it("ignores errors, unexpected paths, redirects, HTML and invalid JSON", async () => {
    const signal = new AbortController().signal;
    const good = {ok: true, url, redirected: false, headers: new Headers({"content-type":"application/json"}), json: async () => ({schema:1,version:"1.495"})};
    for (const response of [{ ...good, ok: false }, { ...good, redirected: true }, { ...good, url: `${origin}/login` }, { ...good, url: "https://another.test/api/public/app-release" }, { ...good, headers: new Headers({"content-type":"text/html"}) }, { ...good, json: async () => {throw new SyntaxError();} }]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      expect(await fetchAppRelease(origin, signal)).toBeNull();
    }
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await fetchAppRelease(origin, signal)).toBeNull();
  });
});
