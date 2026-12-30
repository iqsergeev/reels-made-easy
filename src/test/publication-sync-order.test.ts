import { describe, expect, it } from "vitest";
import { collectSyncJobs } from "@/lib/publish-status.server";
import type { PlatformPublication } from "@/lib/publish-status";

const NOW = Date.parse("2026-12-30T16:47:00.000Z");

function pending(outputId: string, postId: string, scheduledFor: string | null): [string, PlatformPublication[]] {
  return [
    outputId,
    [
      {
        platform: "instagram",
        status: "scheduled",
        postUrl: null,
        error: null,
        scheduledFor,
        zernioPostId: postId,
        publishedAt: null,
        accountId: "acc",
      },
    ],
  ];
}

describe("collectSyncJobs", () => {
  it("checks an overdue publication even when 31 future ones come earlier in table order", () => {
    const rows: [string, PlatformPublication[]][] = [];
    for (let i = 0; i < 31; i += 1) {
      rows.push(pending("future-" + i, "post-future-" + i, new Date(Date.parse("2026-12-31T05:00:00.000Z") + i * 3_600_000).toISOString()));
    }
    rows.push(pending("stuck", "6b32686343a82bf1df714cf6", "2026-12-30T07:30:00.000Z"));
    const jobs = collectSyncJobs(new Map(rows), [], NOW);
    expect(jobs[0]).toEqual({ outputId: "stuck", postId: "6b32686343a82bf1df714cf6" });
    expect(jobs.some((j) => j.outputId === "stuck")).toBe(true);
  });

  it("keeps the usual cap for future publications and orders them by nearest time", () => {
    const rows: [string, PlatformPublication[]][] = [];
    for (let i = 39; i >= 0; i -= 1) {
      rows.push(pending("f-" + i, "p-" + i, new Date(Date.parse("2027-01-01T00:00:00.000Z") + i * 3_600_000).toISOString()));
    }
    const jobs = collectSyncJobs(new Map(rows), [], NOW);
    expect(jobs).toHaveLength(30);
    expect(jobs[0]?.outputId).toBe("f-0");
    expect(jobs[29]?.outputId).toBe("f-29");
  });

  it("includes every overdue publication beyond the usual cap", () => {
    const rows: [string, PlatformPublication[]][] = [];
    for (let i = 0; i < 35; i += 1) rows.push(pending("d-" + i, "pd-" + i, "2026-12-30T07:30:00.000Z"));
    for (let i = 0; i < 5; i += 1) rows.push(pending("f-" + i, "pf-" + i, "2027-01-02T07:30:00.000Z"));
    const jobs = collectSyncJobs(new Map(rows), [], NOW);
    expect(jobs.filter((j) => j.outputId.startsWith("d-"))).toHaveLength(35);
  });
});
