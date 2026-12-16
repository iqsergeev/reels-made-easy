import { describe, expect, it } from "vitest";
import { videoMemoryInput } from "@/lib/production-video-memory";

const base = { lang: "ru", format: "video", brief: "" } as const;

describe("server action: видео из явно выбранной Памяти", () => {
  it("допускает только явный выбор личной Памяти или точного Instagram", () => {
    expect(videoMemoryInput.parse({ ...base, source: { kind: "author" } })).toMatchObject({ source: { kind: "author" }, count: 1 });
    expect(videoMemoryInput.parse({ ...base, source: { kind: "instagram", accountId: "exact_1" } })).toMatchObject({ source: { kind: "instagram", accountId: "exact_1" } });
    for (const data of [
      base,
      { ...base, source: null },
      { ...base, source: { kind: "instagram", accountId: "" } },
      { ...base, source: { kind: "instagram", accountId: ":author" } },
      { ...base, source: { kind: "author", accountId: "exact_1" } },
      { ...base, source: { kind: "author" }, userId: "wrong" },
      { ...base, source: { kind: "author" }, count: 100 },
    ]) {
      expect(videoMemoryInput.safeParse(data).success).toBe(false);
    }
  });
});
