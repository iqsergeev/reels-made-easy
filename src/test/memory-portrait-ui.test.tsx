import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryPortrait } from "@/components/cabinet/MemoryPortrait";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const getMemoryPortrait = vi.fn();
const saveMemoryPortrait = vi.fn();
vi.mock("@/lib/author-unpack.functions", () => ({
  getMemoryPortrait: (...a: unknown[]) => getMemoryPortrait(...a),
  saveMemoryPortrait: (...a: unknown[]) => saveMemoryPortrait(...a),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("«База знаний о тебе»: портрет в одном поле", () => {
  it("показывает собранный текст, счётчик и пометку; «Сохранить» включается после правки и сохраняет", async () => {
    getMemoryPortrait.mockResolvedValue({
      ok: true,
      hasProfile: true,
      built: "1. Кто ты\nРиелтор",
      saved: null,
      savedAt: null,
    });
    saveMemoryPortrait.mockResolvedValue({ ok: true, saved: "1. Кто ты\nРиелтор 6 лет", savedAt: "2026-12-11T17:00:00Z" });
    render(<MemoryPortrait lang="ru" />);
    const field = (await screen.findByTestId("memory-portrait-text")) as HTMLTextAreaElement;
    expect(field.value).toBe("1. Кто ты\nРиелтор");
    expect(screen.getByTestId("memory-counter").textContent?.replace(/\s/g, " ")).toBe("17 из 10 000");
    expect(screen.getByTestId("memory-note").textContent).toMatch(/в каждом ответе/);
    const save = screen.getByTestId("memory-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "1. Кто ты\nРиелтор 6 лет" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(saveMemoryPortrait).toHaveBeenCalledWith({ data: { text: "1. Кто ты\nРиелтор 6 лет" } }));
    await waitFor(() => expect(screen.getByTestId("memory-status").textContent).toBe("Сохранено"));
    expect(save.disabled).toBe(true);
  });

  it("сохранённый портрет важнее собранного, «Собрать заново» возвращает собранный", async () => {
    getMemoryPortrait.mockResolvedValue({
      ok: true,
      hasProfile: true,
      built: "собрано",
      saved: "моё",
      savedAt: "2026-12-11T17:00:00Z",
    });
    render(<MemoryPortrait lang="ru" />);
    const field = (await screen.findByTestId("memory-portrait-text")) as HTMLTextAreaElement;
    expect(field.value).toBe("моё");
    fireEvent.click(screen.getByTestId("memory-rebuild"));
    expect(field.value).toBe("собрано");
  });

  it("сбой загрузки - сообщение и «Повторить», без вылета", async () => {
    getMemoryPortrait.mockResolvedValue({ ok: false, error: "x" });
    render(<MemoryPortrait lang="ru" />);
    expect(await screen.findByTestId("memory-error")).toBeTruthy();
  });
});
