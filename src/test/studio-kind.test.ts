import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDIO_KIND,
  parseStudioKind,
  STUDIO_KINDS,
  studioSearch,
} from "@/lib/studio-kind";

describe("studio kind", () => {
  it("shows the growth path: regular, reach, expert, then video cuts", () => {
    expect(STUDIO_KINDS).toEqual(["regular", "reach", "expert", "cuts"]);
  });

  it("defaults to regular reels — the only working generator today", () => {
    expect(DEFAULT_STUDIO_KIND).toBe("regular");
    expect(parseStudioKind("")).toBe("regular");
    expect(parseStudioKind("?settings=email")).toBe("regular");
    expect(parseStudioKind("?studio=unknown")).toBe("regular");
  });

  it("reads reach and expert from the address", () => {
    expect(parseStudioKind("?studio=reach")).toBe("reach");
    expect(parseStudioKind("studio=expert&ig=studio")).toBe("expert");
    expect(parseStudioKind("?studio=regular")).toBe("regular");
    expect(parseStudioKind("?studio=cuts")).toBe("cuts");
  });

  it("writes the param only when it is not the default", () => {
    expect(studioSearch("", "regular")).toBe("");
    expect(studioSearch("?studio=reach", "regular")).toBe("");
    expect(studioSearch("", "reach")).toBe("?studio=reach");
    expect(studioSearch("?settings=email", "expert")).toBe("?settings=email&studio=expert");
    expect(studioSearch("?studio=reach&settings=email", "regular")).toBe("?settings=email");
  });
});
