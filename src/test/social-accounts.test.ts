import { describe, expect, it } from "vitest";
import {
  accountCountLabel,
  accountLimit,
  canAddAccount,
  nextPrimary,
  pickPublishAccounts,
  publicationMatchesAccount,
  splitIntoPosts,
  toAccountItems,
  withLegacyAccounts,
} from "@/lib/social-accounts";
import {
  availableAccountTargets,
  publicationsFromZernioPost,
  replacePublications,
} from "@/lib/publish-status";
import { postsForAccount } from "@/lib/stats";
import { accountCovered, publishAccess } from "@/lib/account-addons";
import { publishIdempotencyKey } from "@/lib/publish-targets";

const row = (
  platform: string,
  id: string,
  at: string,
  extra: Partial<{ username: string; autopilot: boolean }> = {},
) => ({
  platform,
  zernio_account_id: id,
  username: extra.username ?? id,
  autopilot: extra.autopilot ?? true,
  connected_at: at,
});

describe("лимит аккаунтов", () => {
  it("без подписки - один аккаунт на сеть, с подпиской - без ограничения", () => {
    expect(accountLimit(false)).toBe(1);
    expect(accountLimit(true)).toBeNull();
    expect(canAddAccount({ active: false, count: 0 })).toBe(true);
    expect(canAddAccount({ active: false, count: 1 })).toBe(false);
    expect(canAddAccount({ active: true, count: 1 })).toBe(true);
    expect(canAddAccount({ active: true, count: 50 })).toBe(true);
  });

  it("счётчик без лимита: «N аккаунтов»", () => {
    expect(accountCountLabel(1, "ru")).toBe("1 аккаунт");
    expect(accountCountLabel(3, "ru")).toBe("3 аккаунта");
    expect(accountCountLabel(11, "ru")).toBe("11 аккаунтов");
    expect(accountCountLabel(21, "ru")).toBe("21 аккаунт");
    expect(accountCountLabel(2, "en")).toBe("2 accounts");
  });
});

describe("список аккаунтов", () => {
  it("основной - из profiles, иначе самый старый; старые подключения не теряются", () => {
    const items = toAccountItems(
      [
        row("instagram", "ig2", "2026-11-20T00:00:00Z"),
        row("instagram", "ig1", "2026-11-10T00:00:00Z"),
        row("tiktok", "tt1", "2026-11-11T00:00:00Z"),
      ],
      { instagram: "ig2", tiktok: null },
    );
    expect(items.map((i) => i.id)).toEqual(["ig1", "tt1", "ig2"]);
    expect(items.find((i) => i.id === "ig2")?.primary).toBe(true);
    expect(items.find((i) => i.id === "ig1")?.primary).toBe(false);
    expect(items.find((i) => i.id === "tt1")?.primary).toBe(true);

    const legacy = withLegacyAccounts([], {
      instagram: { id: "old", username: "@shop" },
      tiktok: null,
    });
    expect(legacy).toEqual([
      {
        id: "old",
        platform: "instagram",
        username: "shop",
        autopilot: true,
        primary: true,
        connectedAt: "",
      },
    ]);
    expect(withLegacyAccounts(items, { instagram: { id: "ig1", username: "x" } })).toHaveLength(3);
  });

  it("после отключения основного основным становится следующий", () => {
    const items = toAccountItems(
      [
        row("instagram", "ig1", "2026-11-10T00:00:00Z"),
        row("instagram", "ig2", "2026-11-20T00:00:00Z"),
      ],
      { instagram: "ig1" },
    );
    expect(nextPrimary(items, "instagram", "ig1")?.id).toBe("ig2");
    expect(nextPrimary(items.slice(0, 1), "instagram", "ig1")).toBeNull();
  });
});

describe("публикация в несколько аккаунтов", () => {
  const own = [
    { platform: "instagram" as const, id: "ig1", primary: true },
    { platform: "instagram" as const, id: "ig2", primary: false },
    { platform: "tiktok" as const, id: "tt1", primary: true },
    { platform: "facebook" as const, id: "fb1", primary: true },
  ];

  it("без выбора аккаунтов - основной каждой сети, как раньше", () => {
    expect(
      pickPublishAccounts({ own, platforms: ["instagram", "tiktok"] }).map((a) => a.id),
    ).toEqual(["ig1", "tt1"]);
  });

  it("выбранные аккаунты - только свои; для сети без выбора - основной", () => {
    const picked = pickPublishAccounts({
      own,
      accountIds: ["ig2", "foreign", "tt1"],
      platforms: ["instagram", "tiktok", "facebook"],
    });
    expect(picked.map((a) => a.id)).toEqual(["ig2", "tt1", "fb1"]);
  });

  it("в одном посте Zernio - не больше одного аккаунта сети, основные в первом", () => {
    const posts = splitIntoPosts(own.slice(0, 3));
    expect(posts.map((p) => p.map((a) => a.id))).toEqual([["ig1", "tt1"], ["ig2"]]);
  });

  it("свой ключ идемпотентности у поста с не основными аккаунтами", () => {
    const main = publishIdempotencyKey("o1", undefined, ["instagram", "tiktok"]);
    expect(main).toBe("o1-now-instagram,tiktok");
    expect(publishIdempotencyKey("o1", undefined, ["instagram"], null, null, ["ig2"])).toBe(
      "o1-now-instagram-aig2",
    );
  });

  it("строки публикаций по аккаунтам: старые без id - у основного", () => {
    const pubs = [
      { platform: "instagram" as const, status: "published" as const, accountId: null },
      { platform: "instagram" as const, status: "failed" as const, accountId: "ig2" },
    ];
    expect(publicationMatchesAccount(pubs[0]!, own[0]!)).toBe(true);
    expect(publicationMatchesAccount(pubs[0]!, own[1]!)).toBe(false);
    expect(availableAccountTargets(own.slice(0, 3), pubs).map((a) => a.id)).toEqual(["ig2", "tt1"]);
  });

  it("ответ Zernio с двумя аккаунтами Instagram даёт две строки", () => {
    const rows = publicationsFromZernioPost({
      _id: "p1",
      status: "scheduled",
      scheduledFor: "2099-01-01T00:00:00Z",
      platforms: [
        { platform: "instagram", accountId: "ig1" },
        { platform: "instagram", accountId: { _id: "ig2" } },
      ],
    });
    expect(rows.map((r) => r.accountId)).toEqual(["ig1", "ig2"]);
    const merged = replacePublications(
      [{ platform: "instagram", status: "failed", accountId: "ig2" }],
      rows.slice(1),
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.status).toBe("scheduled");
  });

  it("доплата считается по каждому аккаунту", () => {
    const access = publishAccess({
      config: { offerId: "x", offerName: "x", enforce: true },
      isOwner: false,
      rows: [
        {
          platform: "instagram",
          zernio_account_id: "ig2",
          source: "lava",
          status: "active",
          expires_at: "2099-01-01T00:00:00Z",
        },
      ],
      ids: { instagram: "ig1" },
      extraIds: ["ig2"],
    });
    expect(accountCovered(access, "ig1")).toBe(false);
    expect(accountCovered(access, "ig2")).toBe(true);
    expect(accountCovered({ enforced: false }, "ig1")).toBe(true);
  });
});

describe("статистика по аккаунту", () => {
  const accounts = [
    { id: "ig1", platform: "instagram" as const, username: "a", primary: true },
    { id: "ig2", platform: "instagram" as const, username: "b", primary: false },
  ];
  const posts = [
    {
      zernioPostId: "p1",
      platform: "instagram" as const,
      publishedAt: "2026-11-20T00:00:00Z",
      accountId: "ig1",
    },
    {
      zernioPostId: "p2",
      platform: "instagram" as const,
      publishedAt: "2026-11-20T00:00:00Z",
      accountId: "ig2",
    },
    {
      zernioPostId: "p0",
      platform: "instagram" as const,
      publishedAt: "2026-11-20T00:00:00Z",
      accountId: null,
    },
    {
      zernioPostId: "p3",
      platform: "tiktok" as const,
      publishedAt: "2026-11-20T00:00:00Z",
      accountId: "tt1",
    },
  ];

  it("все вместе, один аккаунт и старые строки у основного", () => {
    expect(postsForAccount(posts, null, accounts)).toHaveLength(4);
    expect(postsForAccount(posts, "ig1", accounts).map((p) => p.zernioPostId)).toEqual([
      "p1",
      "p0",
    ]);
    expect(postsForAccount(posts, "ig2", accounts).map((p) => p.zernioPostId)).toEqual(["p2"]);
    expect(postsForAccount(posts, "unknown", accounts)).toEqual([]);
  });
});
