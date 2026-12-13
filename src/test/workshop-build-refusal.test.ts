import { describe, expect, it } from "vitest";
import { splitReusedBackings } from "@/lib/workshop-drafts";

describe("splitReusedBackings (1.424)", () => {
  const drafts = [
    { id: "1", path: "u/a.mov" },
    { id: "2", path: "u/b.mov" },
    { id: "3", path: "u/c.mov" },
  ];
  it("keeps drafts on fresh backings and flags the ones already built (no subscription)", () => {
    expect(splitReusedBackings(drafts, ["u/b.mov"])).toEqual({ allowed: ["1", "3"], reused: ["2"] });
  });
  it("one reused draft does not drag the others down", () => {
    const res = splitReusedBackings(drafts, ["u/a.mov"]);
    expect(res.allowed).toEqual(["2", "3"]);
  });
  it("flags a second draft on the same backing inside one request", () => {
    const res = splitReusedBackings([...drafts, { id: "4", path: "u/a.mov" }], []);
    expect(res).toEqual({ allowed: ["1", "2", "3"], reused: ["4"] });
  });
  it("nothing reused - everything goes", () => {
    expect(splitReusedBackings(drafts, []).reused).toEqual([]);
  });
});
