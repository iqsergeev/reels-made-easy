import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db: { profiles: Row[]; social_accounts: Row[]; user_features: Row[] } = {
  profiles: [],
  social_accounts: [],
  user_features: [],
};
const keyOf = vi.fn<(u: string) => Promise<string | undefined>>();
const remote =
  vi.fn<
    (k: string, p: string) => Promise<Array<{ id: string; username: string; displayName: string }>>
  >();

vi.mock("@/lib/zernio-key.server", () => ({ zernioKeyOf: (u: string) => keyOf(u) }));
vi.mock("@/lib/zernio.server", () => ({
  profileTiktokAccounts: (k: string, p: string) => remote(k, p),
}));

function fakeAdmin() {
  const from = (table: keyof typeof db) => {
    let rows = [...db[table]];
    let pending: Row | null = null;
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), q),
      limit: (n: number) => ((rows = rows.slice(0, n)), q),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      insert: async (r: Row) => {
        db[table].push({ autopilot: true, connected_at: "2026-12-15T00:00:00Z", ...r });
        return { error: null };
      },
      update: (patch: Row) => {
        pending = patch;
        return q;
      },
      then: (ok: (v: { data: unknown; error: null }) => unknown) => {
        if (pending)
          for (const r of rows) Object.assign(db[table].find((x) => x === r) ?? r, pending);
        return Promise.resolve({ data: rows, error: null }).then(ok);
      },
    };
    return q;
  };
  return { from };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeAdmin() }));

import { syncTiktokAccounts } from "@/lib/tiktok-sync.server";

beforeEach(() => {
  db.profiles = [
    {
      user_id: "me",
      zernio_profile_id: "prof-me",
      zernio_account_id: "ig-1",
      instagram_username: "my.inst",
      zernio_tiktok_account_id: null,
      tiktok_username: null,
      subscription_status: "active",
      subscription_expires_at: "2099-01-01T00:00:00Z",
    },
  ];
  db.social_accounts = [
    {
      user_id: "me",
      platform: "instagram",
      zernio_account_id: "ig-1",
      username: "my.inst",
      autopilot: true,
      connected_at: "2026-12-14T21:45:22Z",
    },
  ];
  db.user_features = [];
  keyOf.mockReset().mockResolvedValue("own-key");
  remote.mockReset().mockResolvedValue([]);
});

describe("синхронизация TikTok в списке «Аккаунты»", () => {
  it("добавляет TikTok из профиля пользователя и делает его основным, Instagram не меняется", async () => {
    remote.mockResolvedValue([{ id: "tt-1", username: "avatar", displayName: "" }]);
    const igBefore = JSON.stringify(db.social_accounts[0]);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 1, foreign: false });
    expect(remote).toHaveBeenCalledWith("own-key", "prof-me");
    expect(db.social_accounts.find((r) => r["zernio_account_id"] === "tt-1")).toMatchObject({
      user_id: "me",
      platform: "tiktok",
      username: "avatar",
    });
    expect(db.profiles[0]).toMatchObject({
      zernio_tiktok_account_id: "tt-1",
      tiktok_username: "avatar",
    });
    expect(JSON.stringify(db.social_accounts[0])).toBe(igBefore);
    expect(db.profiles[0]).toMatchObject({
      zernio_account_id: "ig-1",
      instagram_username: "my.inst",
    });
  });

  it("несколько TikTok в профиле - добавляет все", async () => {
    remote.mockResolvedValue([
      { id: "tt-1", username: "a", displayName: "" },
      { id: "tt-2", username: "b", displayName: "" },
    ]);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 2, foreign: false });
    expect(db.social_accounts.filter((r) => r["platform"] === "tiktok")).toHaveLength(2);
  });

  it("уже записанный TikTok повторно не добавляет", async () => {
    db.social_accounts.push({
      user_id: "me",
      platform: "tiktok",
      zernio_account_id: "tt-1",
      username: "a",
      autopilot: true,
      connected_at: "2026-12-01T00:00:00Z",
    });
    db.profiles[0]!["zernio_tiktok_account_id"] = "tt-1";
    remote.mockResolvedValue([{ id: "tt-1", username: "a", displayName: "" }]);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 0, foreign: false });
    expect(db.social_accounts.filter((r) => r["platform"] === "tiktok")).toHaveLength(1);
  });

  it("TikTok, записанный за другим пользователем, не трогает и сообщает об этом", async () => {
    db.social_accounts.push({
      user_id: "other",
      platform: "tiktok",
      zernio_account_id: "tt-9",
      username: "x",
      autopilot: true,
      connected_at: "2026-12-01T00:00:00Z",
    });
    remote.mockResolvedValue([{ id: "tt-9", username: "x", displayName: "" }]);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 0, foreign: true });
    expect(db.social_accounts.find((r) => r["zernio_account_id"] === "tt-9")).toMatchObject({
      user_id: "other",
    });
  });

  it("без своего ключа или без профиля ничего не читает и не пишет", async () => {
    keyOf.mockResolvedValue(undefined);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 0, foreign: false });
    keyOf.mockResolvedValue("own-key");
    db.profiles[0]!["zernio_profile_id"] = null;
    expect(await syncTiktokAccounts("me")).toEqual({ added: 0, foreign: false });
    expect(remote).not.toHaveBeenCalled();
  });

  it("без подписки второй TikTok не добавляется (лимит один на сеть)", async () => {
    db.profiles[0]!["subscription_status"] = "none";
    db.social_accounts.push({
      user_id: "me",
      platform: "tiktok",
      zernio_account_id: "tt-1",
      username: "a",
      autopilot: true,
      connected_at: "2026-12-01T00:00:00Z",
    });
    db.profiles[0]!["zernio_tiktok_account_id"] = "tt-1";
    remote.mockResolvedValue([
      { id: "tt-1", username: "a", displayName: "" },
      { id: "tt-2", username: "b", displayName: "" },
    ]);
    expect(await syncTiktokAccounts("me")).toEqual({ added: 0, foreign: false });
  });
});
