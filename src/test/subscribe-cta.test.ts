import { describe, expect, it } from "vitest";
import type { Screen } from "@/lib/cabinet-content";
import { canShowSubscribeCta, hasUploadedBatch, subscribeBarAllowedOn } from "@/lib/subscribe-cta";

const BEFORE_HOOKS: Screen[] = ["onboard", "start", "memes", "calendar"];
const FROM_HOOKS: Screen[] = ["hooks", "queued", "magic", "done"];

describe("canShowSubscribeCta", () => {
  it("hides the subscribe CTA on onboarding and the upload step when there is no batch yet", () => {
    for (const screen of BEFORE_HOOKS) {
      expect(canShowSubscribeCta({ screen, hasBatch: false }), screen).toBe(false);
    }
  });

  it("shows the CTA from the hook step onward, even before a batch is saved", () => {
    for (const screen of FROM_HOOKS) {
      expect(canShowSubscribeCta({ screen, hasBatch: false }), screen).toBe(true);
    }
  });

  it("shows the CTA on every cabinet screen once a batch or asset already exists", () => {
    const screens: Screen[] = [...BEFORE_HOOKS, ...FROM_HOOKS];
    for (const screen of screens) {
      expect(canShowSubscribeCta({ screen, hasBatch: true }), screen).toBe(true);
    }
  });
});

describe("hasUploadedBatch", () => {
  it("is false when nothing has been uploaded", () => {
    expect(hasUploadedBatch({})).toBe(false);
    expect(hasUploadedBatch({ batch: null, latest: null, activeBatches: [] })).toBe(false);
  });

  it("is true when a ready batch, the latest batch, or an in-flight batch exists", () => {
    expect(hasUploadedBatch({ batch: { id: "1" } })).toBe(true);
    expect(hasUploadedBatch({ latest: { id: "2" } })).toBe(true);
    expect(hasUploadedBatch({ activeBatches: [{ id: "3" }] })).toBe(true);
  });
});

describe("subscribeBarAllowedOn", () => {
  it("hides the sticky bar on «Подписка», «Социальные сети», chat and account settings", () => {
    expect(subscribeBarAllowedOn("subscription")).toBe(false);
    expect(subscribeBarAllowedOn("socials")).toBe(false);
    expect(subscribeBarAllowedOn("chat")).toBe(false);
    expect(subscribeBarAllowedOn("settings")).toBe(false);
    for (const screen of ["start", "hooks", "queued", "magic", "done", "memes", "calendar"] as Screen[]) {
      expect(subscribeBarAllowedOn(screen), screen).toBe(true);
    }
  });
});
