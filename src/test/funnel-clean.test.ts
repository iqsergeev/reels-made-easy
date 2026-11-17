import { describe, expect, it } from "vitest";
import { funnelBackingPath, funnelCopyKey, isCleanFunnelBatch, isFunnelSourcePath } from "@/lib/funnel-clean";
import { isOwnBackingPath, reachBackingCopyPath } from "@/lib/reach-section";

const u = "22222222-2222-4222-8222-222222222222";

describe("funnel builds without the demo watermark", () => {
  it("puts funnel uploads into <user>/funnel/ and keeps them in «Твои подложки»", () => {
    const p = funnelBackingPath(u, "k1", "my clip.mp4");
    expect(p.startsWith(`${u}/funnel/k1-`)).toBe(true);
    expect(isFunnelSourcePath(u, p)).toBe(true);
    expect(isOwnBackingPath(u, p)).toBe(true);
  });

  it("recognizes a funnel copy and rejects other paths", () => {
    expect(isFunnelSourcePath(u, reachBackingCopyPath(u, funnelCopyKey("ab12cd34"), "a.mp4"))).toBe(true);
    expect(isFunnelSourcePath(u, `${u}/reach/ab12cd34-a.mp4`)).toBe(false);
    expect(isFunnelSourcePath(u, `${u}/abc-a.mp4`)).toBe(false);
    expect(isFunnelSourcePath(u, `other/funnel/a.mp4`)).toBe(false);
    expect(isFunnelSourcePath(u, `${u}/funnel/../x.mp4`)).toBe(false);
  });

  it("is clean only for the first non-reach build made entirely of funnel videos", () => {
    const paths = [funnelBackingPath(u, "a", "a.mp4"), funnelBackingPath(u, "b", "b.mp4")];
    expect(isCleanFunnelBatch({ userId: u, kind: "standard", paths, earlierBatches: 0 })).toBe(true);
    expect(isCleanFunnelBatch({ userId: u, kind: null, paths, earlierBatches: 0 })).toBe(true);
    expect(isCleanFunnelBatch({ userId: u, kind: "standard", paths, earlierBatches: 1 })).toBe(false);
    expect(isCleanFunnelBatch({ userId: u, kind: "reach", paths, earlierBatches: 0 })).toBe(false);
    expect(isCleanFunnelBatch({ userId: u, kind: "standard", paths: [...paths, `${u}/x-c.mp4`], earlierBatches: 0 })).toBe(false);
    expect(isCleanFunnelBatch({ userId: u, kind: "standard", paths: [], earlierBatches: 0 })).toBe(false);
  });
});
