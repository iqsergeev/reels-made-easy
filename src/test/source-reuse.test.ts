import { describe, expect, it } from "vitest";
import { pathsNeedingCopy, sourceCopyPath } from "@/lib/source-reuse";
import { isOwnBackingPath } from "@/lib/reach-section";

describe("повторная подложка в «Роликах из галереи»", () => {
  it("copies only paths already used in a reel or repeated in the request", () => {
    expect([...pathsNeedingCopy(["u/a.mp4", "u/b.mp4", "u/a.mp4"], ["u/b.mp4"])]).toEqual([1, 2]);
    expect(pathsNeedingCopy(["u/a.mp4"], []).size).toBe(0);
  });

  it("puts the copy into the service folder that «Ваши подложки» skips", () => {
    const path = sourceCopyPath("u1", "ex1.mp4", "abcd1234");
    expect(path).toBe("u1/reach/abcd1234-ex1.mp4");
    expect(isOwnBackingPath("u1", path)).toBe(false);
  });
});
