import { describe, expect, it } from "vitest";
import {
  canPublishItem,
  defaultPublishTargets,
  publishIdempotencyKey,
  publishModeForItem,
  resolvePublishAccounts,
} from "@/lib/publish-targets";

const ig = { username: "alex.sergeev_live" };
const tt = { username: "avatarsergeev" };

describe("defaultPublishTargets", () => {
  it("selects every connected network and skips the rest", () => {
    expect(defaultPublishTargets({ instagram: ig, tiktok: tt })).toEqual(["instagram", "tiktok"]);
    expect(defaultPublishTargets({ instagram: ig, tiktok: null })).toEqual(["instagram"]);
    expect(defaultPublishTargets({ instagram: null, tiktok: tt })).toEqual(["tiktok"]);
    expect(defaultPublishTargets({ instagram: null, tiktok: null })).toEqual([]);
  });
});

describe("resolvePublishAccounts", () => {
  const ids = { instagram: "ig-1", tiktok: "tt-1" };

  it("returns only requested accounts that have an id", () => {
    expect(resolvePublishAccounts(["instagram", "tiktok"], ids)).toEqual([
      { platform: "instagram", id: "ig-1" },
      { platform: "tiktok", id: "tt-1" },
    ]);
    expect(resolvePublishAccounts(["tiktok"], ids)).toEqual([{ platform: "tiktok", id: "tt-1" }]);
    expect(resolvePublishAccounts(["instagram"], { instagram: null, tiktok: "tt-1" })).toEqual([]);
  });

  it("ignores duplicates, empty ids and unknown names", () => {
    expect(resolvePublishAccounts(["instagram", "instagram"], ids)).toEqual([{ platform: "instagram", id: "ig-1" }]);
    expect(resolvePublishAccounts(["instagram"], { instagram: "  ", tiktok: "tt-1" })).toEqual([]);
    expect(resolvePublishAccounts(["instagram", "foo" as "instagram"], { instagram: "", tiktok: "tt-1" })).toEqual([]);
  });

  it("does not invent accounts from ids that were not requested", () => {
    expect(resolvePublishAccounts([], ids)).toEqual([]);
    expect(resolvePublishAccounts(["tiktok"], { instagram: "ig-1", tiktok: null })).toEqual([]);
  });
});

describe("canPublishItem and publishModeForItem", () => {
  it("blocks already published or scheduled reels", () => {
    expect(canPublishItem("none")).toBe(true);
    expect(canPublishItem("draft")).toBe(true);
    expect(canPublishItem("published")).toBe(false);
    expect(canPublishItem("scheduled")).toBe(false);
    expect(canPublishItem("publishing")).toBe(false);
  });

  it("schedules a future slot and publishes a past one now", () => {
    const now = Date.parse("2026-11-17T18:00:00.000Z");
    expect(publishModeForItem("2026-11-18T06:00:00.000Z", now)).toBe("schedule");
    expect(publishModeForItem("2026-11-17T10:00:00.000Z", now)).toBe("now");
  });
});

describe("publishIdempotencyKey", () => {
  it("includes sorted platforms so a different set is a new post", () => {
    expect(publishIdempotencyKey("o1", "2026-11-18T06:00:00.000Z", ["tiktok", "instagram"])).toBe(
      "o1-2026-11-18T06:00:00.000Z-instagram,tiktok",
    );
    expect(publishIdempotencyKey("o1", undefined, ["instagram"])).toBe("o1-now-instagram");
  });
});
