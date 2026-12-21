import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectErrorKind,
  connectUrlErrorCode,
  isMobileConnectBrowser,
  openConnectTab,
} from "@/lib/social-connect";
import { parseConnectReturn } from "@/lib/instagram-connect";
import {
  disconnectProfileAccount,
  onlyProfileAccount,
  connectUrl,
  createVideoPost,
  listConnectChoices,
  selectConnectChoice,
} from "@/lib/zernio.server";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connect errors", () => {
  it("maps Zernio codes to clear kinds", () => {
    expect(connectErrorKind("instagram_login_method_mismatch")).toBe("duplicate");
    expect(connectErrorKind("account_limit_exceeded")).toBe("limit");
    expect(connectErrorKind("platform_account_limit")).toBe("limit");
    expect(connectErrorKind("payment_required")).toBe("limit");
    expect(connectErrorKind("oauth_denied")).toBe("cancelled");
    expect(connectErrorKind("reconnect_account_mismatch")).toBe("mismatch");
    expect(connectErrorKind("no_facebook_pages")).toBe("no_pages");
    expect(connectErrorKind("personal_account_not_supported")).toBe("personal");
    expect(connectErrorKind("something_new")).toBe("generic");
    expect(connectErrorKind("")).toBe("generic");
  });

  it("reads limit refusals of the connect url", () => {
    expect(connectUrlErrorCode(403, { code: "platform_account_limit" })).toBe("limit");
    expect(connectUrlErrorCode(402, {})).toBe("limit");
    expect(connectUrlErrorCode(500, { error: "boom" })).toBe("unavailable");
  });

  it("parses the Facebook return and errors with their platform", () => {
    expect(
      parseConnectReturn("?ig=profile&connected=facebook&accountId=fb_1&username=Кофейня"),
    ).toEqual({
      from: "profile",
      ok: true,
      platform: "facebook",
      accountId: "fb_1",
      username: "Кофейня",
    });
    expect(parseConnectReturn("?ig=profile&error=no_facebook_pages&platform=facebook")).toEqual({
      from: "profile",
      ok: false,
      platform: "facebook",
      error: "no_facebook_pages",
    });
  });
});

function fakeWindow(tab: unknown) {
  return { open: vi.fn(() => tab), location: { assign: vi.fn() } } as unknown as Window & {
    open: ReturnType<typeof vi.fn>;
    location: { assign: ReturnType<typeof vi.fn> };
  };
}

describe("openConnectTab", () => {
  it("opens a blank tab on click and points it at the OAuth url", async () => {
    const tab = {
      closed: false,
      opener: {},
      location: { href: "" },
      close: vi.fn(),
      document: null,
    };
    const win = fakeWindow(tab);
    await expect(openConnectTab(async () => "https://zernio.com/oauth/x", win)).resolves.toBe(
      "tab",
    );
    expect(win.open).toHaveBeenCalledWith("", "_blank");
    expect(tab.location.href).toBe("https://zernio.com/oauth/x");
    expect(tab.opener).toBeNull();
    expect(win.location.assign).not.toHaveBeenCalled();
  });

  it("falls back to the same tab when the popup is blocked", async () => {
    const win = fakeWindow(null);
    await expect(openConnectTab(async () => "https://zernio.com/oauth/y", win)).resolves.toBe(
      "same",
    );
    expect(win.location.assign).toHaveBeenCalledWith("https://zernio.com/oauth/y");
  });

  it("closes the blank tab when the url fails", async () => {
    const tab = {
      closed: false,
      opener: {},
      location: { href: "" },
      close: vi.fn(),
      document: null,
    };
    const win = fakeWindow(tab);
    await expect(
      openConnectTab(async () => {
        throw new Error("limit");
      }, win),
    ).rejects.toThrow("limit");
    expect(tab.close).toHaveBeenCalled();
    expect(win.location.assign).not.toHaveBeenCalled();
  });
});

describe("openConnectTab on mobile", () => {
  const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  function mobileWindow(ua = IPHONE, touch = 5) {
    const w = fakeWindow({});
    (w as unknown as { navigator: unknown }).navigator = { userAgent: ua, maxTouchPoints: touch };
    return w;
  }

  it("detects phones and iPadOS desktop UA", () => {
    expect(isMobileConnectBrowser({ navigator: { userAgent: IPHONE, maxTouchPoints: 5 } })).toBe(
      true,
    );
    expect(
      isMobileConnectBrowser({
        navigator: {
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
          maxTouchPoints: 5,
        },
      }),
    ).toBe(true);
    expect(
      isMobileConnectBrowser({
        navigator: {
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
          maxTouchPoints: 0,
        },
      }),
    ).toBe(false);
  });

  it("stays in the same tab on iPhone without window.open", async () => {
    const win = mobileWindow();
    await expect(openConnectTab(async () => "https://zernio.com/oauth/m", win)).resolves.toBe(
      "same",
    );
    expect(win.open).not.toHaveBeenCalled();
    expect(win.location.assign).toHaveBeenCalledWith("https://zernio.com/oauth/m");
  });

  it("rejects cleanly on mobile errors without window.open", async () => {
    const win = mobileWindow();
    await expect(
      openConnectTab(async () => {
        throw new Error("limit");
      }, win),
    ).rejects.toThrow("limit");
    await expect(openConnectTab(async () => "http://bad", win)).rejects.toThrow("bad url");
    expect(win.open).not.toHaveBeenCalled();
    expect(win.location.assign).not.toHaveBeenCalled();
  });
});

type Call = { url: string; method: string; body?: unknown };

function mockZernio(routes: (call: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const call: Call = {
        url: String(url),
        method: init?.method ?? "GET",
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      };
      calls.push(call);
      const res = routes(call);
      return new Response(JSON.stringify(res.body), { status: res.status });
    }),
  );
  return calls;
}

describe("Zernio disconnect", () => {
  it("deletes only an account from the user's own profile", async () => {
    const calls = mockZernio((c) => {
      if (c.method === "GET")
        return {
          status: 200,
          body: { accounts: [{ _id: "acc1", platform: "instagram", profileId: "p1" }] },
        };
      return { status: 200, body: { message: "ok" } };
    });
    await expect(disconnectProfileAccount("k", "p1", "acc1", "instagram")).resolves.toBe("ok");
    expect(
      calls.map((c) => `${c.method} ${c.url.replace("https://zernio.com/api/v1", "")}`),
    ).toEqual(["GET /accounts?profileId=p1&platform=instagram", "DELETE /accounts/acc1"]);
  });

  it("never deletes an account of another profile", async () => {
    const calls = mockZernio(() => ({
      status: 200,
      body: { accounts: [{ _id: "acc1", platform: "instagram", profileId: "other" }] },
    }));
    await expect(disconnectProfileAccount("k", "p1", "acc1", "instagram")).resolves.toBe(
      "not_in_profile",
    );
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("reports a failed Zernio call so the local link stays", async () => {
    mockZernio((c) =>
      c.method === "GET"
        ? {
            status: 200,
            body: { accounts: [{ _id: "acc1", platform: "facebook", profileId: "p1" }] },
          }
        : { status: 500, body: { error: "boom" } },
    );
    await expect(disconnectProfileAccount("k", "p1", "acc1", "facebook")).resolves.toBe("failed");
    mockZernio(() => ({ status: 401, body: { error: "bad key" } }));
    await expect(disconnectProfileAccount("k", "p1", "acc1", "facebook")).resolves.toBe("failed");
  });

  it("treats an already removed account as done", async () => {
    mockZernio((c) =>
      c.method === "GET"
        ? {
            status: 200,
            body: { accounts: [{ _id: "acc1", platform: "instagram", profileId: "p1" }] },
          }
        : { status: 404, body: {} },
    );
    await expect(disconnectProfileAccount("k", "p1", "acc1", "instagram")).resolves.toBe("ok");
  });
});

describe("Zernio Facebook", () => {
  it("asks for the Facebook connect url and reads limit refusals", async () => {
    const calls = mockZernio(() => ({
      status: 200,
      body: { authUrl: "https://facebook.com/dialog" },
    }));
    await expect(
      connectUrl("k", "facebook", "p1", "https://xreels.fun/cabinet?ig=profile"),
    ).resolves.toBe("https://facebook.com/dialog");
    expect(calls[0]!.url).toContain("/connect/facebook?profileId=p1");
    expect(calls[0]!.url).toContain("headless=true");
    expect(calls[0]!.url).not.toContain("loginMethod");
    mockZernio(() => ({ status: 403, body: { code: "platform_account_limit", error: "limit" } }));
    await expect(
      connectUrl("k", "facebook", "p1", "https://xreels.fun/cabinet"),
    ).rejects.toMatchObject({
      code: "limit",
    });
  });

  it("finds the single account for an already connected network", async () => {
    mockZernio(() => ({
      status: 200,
      body: {
        accounts: [
          {
            _id: "fb1",
            platform: "facebook",
            profileId: "p1",
            displayName: "Кофейня",
            username: "cafe",
          },
        ],
      },
    }));
    await expect(onlyProfileAccount("k", "p1", "facebook")).resolves.toMatchObject({
      id: "fb1",
      displayName: "Кофейня",
    });
    mockZernio(() => ({
      status: 200,
      body: {
        accounts: [
          { _id: "a", platform: "instagram", profileId: "p1" },
          { _id: "b", platform: "instagram", profileId: "p1" },
        ],
      },
    }));
    await expect(onlyProfileAccount("k", "p1", "instagram")).resolves.toBeNull();
  });

  it("publishes to a Facebook Page as a Reel", async () => {
    const calls = mockZernio(() => ({
      status: 201,
      body: { post: { _id: "post1", status: "scheduled", platforms: [] } },
    }));
    await createVideoPost("k", {
      accounts: [
        { id: "ig1", platform: "instagram" },
        { id: "fb1", platform: "facebook" },
      ],
      videoUrl: "https://example.com/v.mp4",
      caption: "Привет",
      idempotencyKey: "x",
    });
    const body = calls[0]!.body as {
      platforms: { platform: string; platformSpecificData?: unknown }[];
    };
    expect(body.platforms).toEqual([
      { platform: "instagram", accountId: "ig1" },
      { platform: "facebook", accountId: "fb1", platformSpecificData: { contentType: "reel" } },
    ]);
  });
});

describe("Zernio headless page selection", () => {
  it("lists Facebook pages without exposing page access tokens", async () => {
    const calls = mockZernio(() => ({
      status: 200,
      body: {
        pages: [
          {
            id: "111",
            name: "Кофейня",
            username: "cafe",
            access_token: "secret-page-token",
            category: "Brand",
          },
          { id: "222", name: "Филиал", access_token: "other-secret" },
        ],
      },
    }));
    const res = await listConnectChoices("k", {
      platform: "facebook",
      profileId: "p1",
      tempToken: "tmp",
      connectToken: "ctok",
    });
    expect(res).toEqual({
      ok: true,
      pages: [
        { id: "111", name: "Кофейня", username: "cafe" },
        { id: "222", name: "Филиал", username: "" },
      ],
    });
    expect(JSON.stringify(res)).not.toContain("secret");
    expect(calls[0]!.url).toContain("/connect/facebook/select-page?profileId=p1");
    expect(calls[0]!.url).not.toContain("tmp");
  });

  it("lists Instagram pages linked through Facebook Login and keeps the handle", async () => {
    mockZernio(() => ({
      status: 200,
      body: {
        pages: [
          {
            id: "333",
            name: "Кофейня",
            instagram_business_account: { id: "ig1", username: "coffee.spb" },
            access_token: "secret",
          },
        ],
      },
    }));
    await expect(
      listConnectChoices("k", { platform: "instagram", profileId: "p1", tempToken: "tmp" }),
    ).resolves.toEqual({
      ok: true,
      pages: [{ id: "333", name: "Кофейня", username: "", instagramUsername: "coffee.spb" }],
    });
  });

  it("treats an expired headless token as expired", async () => {
    mockZernio(() => ({
      status: 400,
      body: { code: "invalid_token", error: "tempToken expired" },
    }));
    await expect(
      listConnectChoices("k", { platform: "facebook", profileId: "p1", tempToken: "old" }),
    ).resolves.toEqual({ ok: false, error: "expired" });
  });

  it("selects a Facebook page and returns the new account id", async () => {
    const calls = mockZernio(() => ({
      status: 200,
      body: {
        account: {
          accountId: "acc_fb",
          platform: "facebook",
          username: "cafe",
          selectedPageName: "Кофейня",
        },
      },
    }));
    await expect(
      selectConnectChoice("k", {
        platform: "facebook",
        profileId: "p1",
        pageId: "111",
        tempToken: "tmp",
        connectToken: "ctok",
        userProfile: { id: "1", username: "cafe" },
        redirectUrl: "https://xreels.fun/cabinet?ig=profile",
      }),
    ).resolves.toEqual({ ok: true, accountId: "acc_fb", username: "Кофейня" });
    const body = calls[0]!.body as Record<string, unknown>;
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toContain("/connect/facebook/select-page");
    expect(body["pageId"]).toBe("111");
    expect(body["userProfile"]).toEqual({ id: "1", username: "cafe" });
  });
});
