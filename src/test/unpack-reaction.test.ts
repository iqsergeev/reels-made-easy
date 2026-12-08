import { describe, expect, it } from "vitest";
import { reactionOnly } from "@/lib/author-unpack";
describe("reactionOnly", () => {
  it("live case", () => {
    expect(reactionOnly("Понял, это женщины после родов. Идём дальше: в какой момент они обычно к тебе приходят - сразу, когда вес стоит, или уже после попыток всё вернуть?")).toBe("Понял, это женщины после родов.");
  });
  it("only question -> neutral", () => {
    expect(reactionOnly("А сколько им лет?")).toBe("Понял.");
    expect(reactionOnly("")).toBe("");
  });
  it("question first then statement -> statement", () => {
    expect(reactionOnly("Здорово? Понял тебя.")).toBe("Понял тебя.");
  });
  it("keeps statement, one sentence", () => {
    expect(reactionOnly("Понял, 7 лет - это серьёзно. Записал")).toBe("Понял, 7 лет - это серьёзно.");
  });
  it("strips trailing идём дальше", () => {
    expect(reactionOnly("Понял. Идём дальше:")).toBe("Понял.");
  });
});
