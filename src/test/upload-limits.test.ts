import { describe, expect, it } from "vitest";
import { UPLOAD_MAX, UPLOAD_MIN, applyPickLimit, canStart, uploadLimits } from "@/lib/upload-limits";

const files = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("upload limits: 1–3 files, demo and paid alike", () => {
  it("min 1, max 3", () => {
    expect(UPLOAD_MIN).toBe(1);
    expect(UPLOAD_MAX).toBe(3);
    expect(uploadLimits()).toEqual({ min: 1, max: 3 });
  });
  it("can start with one, two or three files, not zero or four", () => {
    expect(canStart(0)).toBe(false);
    expect(canStart(1)).toBe(true);
    expect(canStart(2)).toBe(true);
    expect(canStart(3)).toBe(true);
    expect(canStart(4)).toBe(false);
  });
  it("keeps the first files up to three and explains the rest", () => {
    const r = applyPickLimit(files(5), 0, uploadLimits());
    expect(r.accepted).toHaveLength(3);
    expect(r.skipped).toBe(2);
    expect(r.message).toContain("3");
    expect(applyPickLimit(files(2), 2, uploadLimits()).accepted).toHaveLength(1);
    expect(applyPickLimit(files(1), 3, uploadLimits()).accepted).toHaveLength(0);
  });
  it("no message when everything fits", () => {
    expect(applyPickLimit(files(2), 0, uploadLimits()).message).toBe("");
  });
  it("demo caps at the remaining allowance", () => {
    const left = uploadLimits({ remaining: 2 });
    expect(left).toEqual({ min: 1, max: 2 });
    expect(canStart(1, left)).toBe(true);
    expect(canStart(2, left)).toBe(true);
    expect(canStart(3, left)).toBe(false);
    const extra = applyPickLimit(files(3), 0, left);
    expect(extra.accepted).toHaveLength(2);
    expect(extra.message).toContain("2");
  });
});
