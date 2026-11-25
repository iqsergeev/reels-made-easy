import { describe, expect, it } from "vitest";
import {
  aggregatePublishStatus,
  availablePublishTargets,
  canAutoScheduleOutput,
  canClearAfterZernioCancel,
  mapPlatformEntryStatus,
  orphanScheduledPostIds,
  unlinkedScheduledPostIds,
  mergePublications,
  publicationsFromZernioPost,
  publishButtonState,
  publishErrorCode,
  publishErrorMessage,
  sameScheduledTime,
  safePostUrl,
  scheduledZernioPostIds,
  shortPublishError,
  type PlatformPublication,
} from "@/lib/publish-status";

const ig = { username: "alex.sergeev_live" };
const tt = { username: "avatarsergeev" };
const both = { instagram: ig, tiktok: tt };

const pub = (over: Partial<PlatformPublication> & Pick<PlatformPublication, "platform" | "status">): PlatformPublication => ({
  postUrl: null,
  error: null,
  scheduledFor: null,
  zernioPostId: "p1",
  ...over,
});

describe("safePostUrl and shortPublishError", () => {
  it("keeps only http(s) links and shortens the error text", () => {
    expect(safePostUrl("https://www.instagram.com/reel/abc")).toBe("https://www.instagram.com/reel/abc");
    expect(safePostUrl("javascript:alert(1)")).toBeNull();
    expect(safePostUrl("/relative")).toBeNull();
    expect(shortPublishError("  Media processing failed  ")).toBe("Media processing failed");
    expect(shortPublishError("x".repeat(200))?.endsWith("…")).toBe(true);
    expect(shortPublishError("   ")).toBeNull();
  });
});

describe("mapPlatformEntryStatus and publicationsFromZernioPost", () => {
  it("maps scheduled, published with a url, failed with a reason, and in-flight", () => {
    const scheduled = mapPlatformEntryStatus({ platform: "instagram", status: "pending" }, { status: "scheduled", scheduledFor: "2027-01-01T09:00:00Z" });
    expect(scheduled).toBe("scheduled");
    expect(mapPlatformEntryStatus({ platform: "instagram", status: "published", platformPostUrl: "https://ig.example/p" }, { status: "partial" })).toBe("published");
    expect(mapPlatformEntryStatus({ platform: "tiktok", status: "failed", errorMessage: "too short" }, { status: "partial" })).toBe("failed");
    expect(mapPlatformEntryStatus({ platform: "instagram", status: "uploading" }, { status: "publishing" })).toBe("publishing");
  });

  it("reads only Instagram and TikTok entries from a Zernio post", () => {
    const rows = publicationsFromZernioPost({
      _id: "post-1",
      status: "partial",
      scheduledFor: "2026-11-18T06:00:00Z",
      platforms: [
        { platform: "instagram", status: "published", platformPostUrl: "https://www.instagram.com/reel/abc" },
        { platform: "tiktok", status: "failed", errorMessage: "Media processing failed: video too short" },
        { platform: "linkedin", status: "published", platformPostUrl: "https://linkedin.com/x" },
      ],
    });
    expect(rows).toEqual([
      {
        platform: "instagram",
        status: "published",
        postUrl: "https://www.instagram.com/reel/abc",
        error: null,
        scheduledFor: "2026-11-18T06:00:00Z",
        zernioPostId: "post-1",
        publishedAt: null,
      },
      {
        platform: "tiktok",
        status: "failed",
        postUrl: null,
        error: "generic",
        scheduledFor: "2026-11-18T06:00:00Z",
        zernioPostId: "post-1",
        publishedAt: null,
      },
    ]);
  });
});

describe("aggregate, available targets and button state", () => {
  it("locks the aggregate as scheduled while a network is still in flight", () => {
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "published" }), pub({ platform: "tiktok", status: "scheduled" })])).toBe("scheduled");
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "published" })])).toBe("published");
    expect(aggregatePublishStatus([pub({ platform: "instagram", status: "failed" })])).toBe("failed");
    expect(aggregatePublishStatus([])).toBe("none");
  });

  it("lets you publish to a connected network that is still unused or failed", () => {
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "published" })])).toEqual(["tiktok"]);
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "failed" })])).toEqual(["instagram", "tiktok"]);
    expect(availablePublishTargets(both, [pub({ platform: "instagram", status: "scheduled" }), pub({ platform: "tiktok", status: "published" })])).toEqual([]);
    expect(availablePublishTargets({ instagram: ig, tiktok: null }, [])).toEqual(["instagram"]);
  });

  it("shows Publish while a network is free, then a disabled Published or Scheduled label", () => {
    expect(publishButtonState(both, [])).toBe("publish");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "published" })])).toBe("publish");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "published" }), pub({ platform: "tiktok", status: "published" })])).toBe("published");
    expect(publishButtonState(both, [pub({ platform: "instagram", status: "scheduled" }), pub({ platform: "tiktok", status: "scheduled" })])).toBe("scheduled");
    expect(publishButtonState({ instagram: null, tiktok: null }, [])).toBe("hidden");
  });

  it("merges a new Zernio result into the existing rows", () => {
    const merged = mergePublications(
      [pub({ platform: "instagram", status: "published", postUrl: "https://ig.example/a" })],
      [pub({ platform: "tiktok", status: "failed", error: "too short" })],
    );
    expect(merged.map((row) => row.platform + ":" + row.status)).toEqual(["instagram:published", "tiktok:failed"]);
  });
});


const errorLabels = {
  key: "Нет связи с сервисом публикации, мы уже чиним",
  quota: "Сервис публикации сейчас недоступен. Попробуй ещё раз позже.",
  network: "Не получилось связаться с сервисом публикации. Попробуй ещё раз.",
  music_login: "Музыка не добавилась: Instagram подключён через вход Instagram. Переподключи его через Facebook.",
  music_track: "Этот трек больше недоступен. Выбери другой или опубликуй без музыки.",
  trial_followers: "Instagram не дал выложить пробный ролик: нужен публичный аккаунт от 200 подписчиков. Выложи в основную ленту.",
  trial_limit: "Instagram ограничил число пробных роликов. Выложи в основную ленту или попробуй позже.",
  generic: "Не получилось опубликовать. Попробуй ещё раз.",
};

describe("publishErrorCode and publishErrorMessage", () => {
  it("maps a revoked key and hides raw API text", () => {
    expect(publishErrorCode("Zernio /posts 401: Invalid, revoked or expired API key.")).toBe("key");
    expect(publishErrorMessage("Zernio /posts 401: Invalid, revoked or expired API key.", errorLabels)).toBe(
      "Нет связи с сервисом публикации, мы уже чиним",
    );
    expect(publishErrorMessage("key", errorLabels)).toBe("Нет связи с сервисом публикации, мы уже чиним");
    expect(publishErrorMessage("sign failed", errorLabels)).toBe("Не получилось опубликовать. Попробуй ещё раз.");
    expect(publishErrorMessage("Видео слишком короткое", errorLabels)).toBe("Видео слишком короткое");
  });
});

describe("canAutoScheduleOutput and scheduledZernioPostIds", () => {
  const future = "2026-11-18T06:00:00.000Z";
  const now = Date.parse("2026-11-17T19:00:00.000Z");

  it("allows a future unsent reel and skips one already queued or published", () => {
    expect(canAutoScheduleOutput({ scheduledFor: future, publications: [], now })).toBe(true);
    expect(canAutoScheduleOutput({ scheduledFor: future, publications: [pub({ platform: "instagram", status: "none", error: "Zernio /posts 400: too long" })], now })).toBe(true);
    expect(canAutoScheduleOutput({ scheduledFor: future, publications: [pub({ platform: "instagram", status: "failed" })], now })).toBe(false);
    expect(canAutoScheduleOutput({ scheduledFor: future, publications: [pub({ platform: "instagram", status: "scheduled" })], now })).toBe(false);
    expect(canAutoScheduleOutput({ scheduledFor: future, publishStatus: "scheduled", now })).toBe(false);
    expect(canAutoScheduleOutput({ scheduledFor: "2026-11-17T10:00:00.000Z", publications: [], now })).toBe(false);
  });

  it("collects scheduled Zernio post ids only for the networks being published now", () => {
    expect(
      scheduledZernioPostIds(
        [
          pub({ platform: "instagram", status: "scheduled", zernioPostId: "post-ig" }),
          pub({ platform: "tiktok", status: "scheduled", zernioPostId: "post-both" }),
        ],
        ["instagram"],
      ),
    ).toEqual(["post-ig"]);
  });
});

describe("orphan scheduled posts and cancel clearing", () => {
  const slot = "2026-11-26T10:00:00.000Z";
  const slotMs = Date.parse(slot);
  const ig = "6af50a53aa283f7c809fc996";
  const tt = "69a77afcdc8cab9432b66623";
  const other = "aaaaaaaaaaaaaaaaaaaaaaaa";

  it("matches the same instant written in different ISO forms", () => {
    expect(sameScheduledTime(slot, "2026-11-26T10:00:00Z")).toBe(true);
    expect(sameScheduledTime(slot, "2026-11-26T15:00:00.000Z")).toBe(false);
  });

  it("returns only unlinked posts on the same slot and accounts", () => {
    const posts = [
      { id: "orphan-13", scheduledFor: slot, platforms: [{ accountId: { _id: ig } }, { accountId: tt }] },
      { id: "kept-13", scheduledFor: slot, platforms: [{ accountId: ig }] },
      { id: "other-user", scheduledFor: slot, platforms: [{ accountId: other }] },
      { id: "other-time", scheduledFor: "2026-11-26T06:00:00.000Z", platforms: [{ accountId: ig }] },
    ];
    expect(
      orphanScheduledPostIds({
        posts,
        accountIds: new Set([ig, tt]),
        slotTimeMs: slotMs,
        keepPostIds: new Set(["kept-13"]),
      }),
    ).toEqual(["orphan-13"]);
  });

  it("clears the calendar only after Zernio confirmed the delete", () => {
    expect(canClearAfterZernioCancel([])).toBe(true);
    expect(canClearAfterZernioCancel(["ok", "missing"])).toBe(true);
    expect(canClearAfterZernioCancel(["ok", "rejected"])).toBe(false);
  });

  it("also lists future unlinked posts that no longer have a calendar slot", () => {
    const now = Date.parse("2026-11-26T03:00:00.000Z");
    expect(
      unlinkedScheduledPostIds({
        posts: [
          { id: "orphan-later", scheduledFor: "2026-11-29T15:00:00.000Z", platforms: [{ accountId: ig }] },
          { id: "kept", scheduledFor: "2026-11-27T06:00:00.000Z", platforms: [{ accountId: ig }] },
          { id: "past", scheduledFor: "2026-11-25T15:00:00.000Z", platforms: [{ accountId: ig }] },
        ],
        accountIds: new Set([ig, tt]),
        keepPostIds: new Set(["kept"]),
        now,
      }),
    ).toEqual(["orphan-later"]);
  });
});
