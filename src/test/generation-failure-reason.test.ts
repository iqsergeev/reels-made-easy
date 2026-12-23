import { describe, expect, it } from "vitest";
import { formatGenerationFailureReason as f } from "@/lib/generation-failure-reason";

describe("formatGenerationFailureReason", () => {
  it("moderation", () => {
    expect(f("400 The input or output was flagged as sensitive. Please try again with different inputs.", "ru")).toBe("Не прошло модерацию - попробуй переформулировать запрос");
    expect(f("content_filter", "en")).toBe("Blocked by safety filter - try rephrasing the prompt");
  });
  it("busy", () => {
    expect(f("Request timed out", "ru")).toBe("Сервер был перегружен - попробуй запустить ещё раз");
    expect(f("HTTP 503", "en")).toBe("Server was busy - try running it again");
  });
  it("file", () => {
    expect(f("400 unsupported image format", "ru")).toBe("Не подошёл файл - попробуй другую картинку или видео");
  });
  it("fallback", () => {
    expect(f(null, "ru")).toBe("Не получилось создать - попробуй ещё раз");
    expect(f("weird", "en")).toBe("Couldn't generate - try again");
  });
  it("no long dash", () => {
    for (const e of ["sensitive", "timeout", "image", ""]) for (const l of ["ru", "en"] as const) expect(f(e, l)).not.toContain("—");
  });
});
