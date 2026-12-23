import { describe, expect, it, vi } from "vitest";
import { assembleErrorText, withNetRetry } from "@/components/cabinet/OkiPodlozhkaFlow";

describe("сборка подложки: повтор и причина", () => {
  it("повторяет запрос один раз после сетевого сбоя", async () => {
    const work = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({ ok: true });
    await expect(withNetRetry(work, 1)).resolves.toEqual({ ok: true });
    expect(work).toHaveBeenCalledTimes(2);
  });
  it("показывает понятную причину обрыва связи", () => {
    expect(assembleErrorText(new TypeError("Failed to fetch"), "ru")).toContain("Связь с сервером прервалась");
    expect(assembleErrorText(new Error("x"), "ru")).toContain("Переписать");
  });
});
