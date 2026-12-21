import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryPortrait } from "@/components/cabinet/MemoryPortrait";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const getMemoryPortrait = vi.fn();
const saveMemoryPortrait = vi.fn();
const pullBaseExpertiseToAccount = vi.fn();
vi.mock("@/lib/author-unpack.functions", () => ({
  getMemoryPortrait: (...a: unknown[]) => getMemoryPortrait(...a),
  saveMemoryPortrait: (...a: unknown[]) => saveMemoryPortrait(...a),
  pullBaseExpertiseToAccount: (...a: unknown[]) => pullBaseExpertiseToAccount(...a),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const layers = { facts: "Риелтор", voice: "Коротко", stories: "Ролик про показ" };

describe("«Моя память»: три слоя", () => {
  it("показывает факты, голос и истории; «Сохранить» пишет три слоя", async () => {
    getMemoryPortrait.mockResolvedValue({
      ok: true,
      hasProfile: true,
      built: "собрано",
      saved: null,
      savedAt: null,
      builtLayers: layers,
      savedLayers: null,
    });
    saveMemoryPortrait.mockResolvedValue({ ok: true, saved: "ok", savedAt: "2026-12-11T17:00:00Z" });
    render(<MemoryPortrait lang="ru" />);
    const facts = (await screen.findByTestId("memory-portrait-text")) as HTMLTextAreaElement;
    expect(facts.value).toBe("Риелтор");
    expect((screen.getByTestId("memory-layer-voice") as HTMLTextAreaElement).value).toBe("Коротко");
    expect((screen.getByTestId("memory-layer-stories") as HTMLTextAreaElement).value).toBe("Ролик про показ");
    expect(screen.getByText("Факты о тебе")).toBeTruthy();
    expect(screen.getByText("Голос и тон")).toBeTruthy();
    expect(screen.getByText("Истории удачных роликов")).toBeTruthy();
    const save = screen.getByTestId("memory-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(facts, { target: { value: "Риелтор 6 лет" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      expect(saveMemoryPortrait).toHaveBeenCalledWith({
        data: { facts: "Риелтор 6 лет", voice: "Коротко", stories: "Ролик про показ" },
      }),
    );
    await waitFor(() => expect(screen.getByTestId("memory-status").textContent).toBe("Сохранено"));
  });

  it("сохранённые слои важнее собранных, «Собрать заново» возвращает собранные", async () => {
    getMemoryPortrait.mockResolvedValue({
      ok: true,
      hasProfile: true,
      built: "собрано",
      saved: "моё",
      savedAt: "2026-12-11T17:00:00Z",
      builtLayers: { facts: "собрано", voice: "", stories: "" },
      savedLayers: { facts: "моё", voice: "мой голос", stories: "моя история" },
    });
    render(<MemoryPortrait lang="ru" />);
    const facts = (await screen.findByTestId("memory-portrait-text")) as HTMLTextAreaElement;
    expect(facts.value).toBe("моё");
    fireEvent.click(screen.getByTestId("memory-rebuild"));
    expect(facts.value).toBe("собрано");
  });

  it("сбой загрузки - сообщение и «Повторить», без вылета", async () => {
    getMemoryPortrait.mockResolvedValue({ ok: false, error: "x" });
    render(<MemoryPortrait lang="ru" />);
    expect(await screen.findByTestId("memory-error")).toBeTruthy();
  });
});
