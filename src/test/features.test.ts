import { describe, expect, it } from "vitest";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import {
  SHOW_TREND_AND_EXPERT_REELS,
  YOUTUBE_CUTS_ENABLED,
  canSeeTrendAndExpertReels,
  canSeeYoutubeCuts,
  canUseReachStudio,
  visibleFunnelBenefits,
  visiblePaywallIncludes,
} from "@/lib/features";
import { DEFAULT_STUDIO_KIND, resolveStudioKind } from "@/lib/studio-kind";

describe("trend and expert reels flag", () => {
  it("is off, so only an admin sees the sections", () => {
    expect(SHOW_TREND_AND_EXPERT_REELS).toBe(false);
    expect(canSeeTrendAndExpertReels(false)).toBe(false);
    expect(canSeeTrendAndExpertReels(true)).toBe(true);
  });

  it("does not open reach studio for a non-admin even with reach_reels", () => {
    expect(canUseReachStudio({ reach: true, admin: false })).toBe(false);
    expect(canUseReachStudio({ reach: true, admin: true })).toBe(true);
    expect(canUseReachStudio({ reach: false, admin: true })).toBe(false);
  });

  it("sends a hidden deep link to the default studio tab", () => {
    expect(resolveStudioKind("reach", false)).toBe(DEFAULT_STUDIO_KIND);
    expect(resolveStudioKind("expert", false)).toBe(DEFAULT_STUDIO_KIND);
  });

  it("drops the funnel theses about reach and expert reels while the sections are hidden", () => {
    expect(ru.funnel.benefits[1]).toMatch(/охватн/i);
    expect(ru.funnel.benefits[2]).toMatch(/экспертн/i);
    expect(en.funnel.benefits[1]!.toLowerCase()).toMatch(/reach/);
    expect(en.funnel.benefits[2]!.toLowerCase()).toMatch(/expert/);
    const visible = visibleFunnelBenefits(ru.funnel.benefits, false);
    expect(visible).toHaveLength(4);
    expect(visible.join(" ")).not.toMatch(/охватн|экспертн|тренд/i);
    expect(visibleFunnelBenefits(ru.funnel.benefits, true)).toEqual(ru.funnel.benefits);
  });
});

describe("YouTube cuts flag", () => {
  it("is off for everyone, including admins", () => {
    expect(YOUTUBE_CUTS_ENABLED).toBe(false);
    expect(canSeeYoutubeCuts()).toBe(false);
    expect(canSeeYoutubeCuts(true)).toBe(true);
  });

  it("drops the paywall line about YouTube cuts while the section is hidden", () => {
    const items = ru.paywall.includes(3);
    expect(items.join(" ")).toMatch(/нарезк/i);
    const visible = visiblePaywallIncludes(items);
    expect(visible.join(" ")).not.toMatch(/нарезк|YouTube/i);
    expect(visiblePaywallIncludes(items, true)).toEqual(items);
    expect(visiblePaywallIncludes(en.paywall.includes(3)).join(" ")).not.toMatch(/YouTube cuts/i);
  });
});
