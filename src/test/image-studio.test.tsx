import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { aspectFromPrompt, contentModel, estimateCost, imageStudioDefaults, imageStudioSwitchModel } from "@/lib/content-models";
import { buildKieTask } from "@/lib/kie-client.server";
import type { GeneratedItem } from "@/lib/content.functions";

const state = vi.hoisted(() => ({ list: [] as unknown[], create: vi.fn(), prepare: vi.fn() }));
vi.mock("@/lib/production-author-copy.functions", () => ({
  prepareImagePrompt: (arg: unknown) => state.prepare(arg),
}));
vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: state.list, live: true }),
  createGeneration: (arg: unknown) => state.create(arg),
  setGeneratedHidden: async () => ({ ok: true }),
}));
vi.mock("@/lib/chat-attachments", () => ({ uploadChatAttachment: async () => ({ path: "u/x.png" }), storageRef: (p: string) => "storage://chat-attachments/" + p }));

import { ImageStudio, historyTurns } from "@/components/cabinet/ImageStudio";

const wrap = () => render(<LangProvider initialLang="ru" initialSource="saved"><ImageStudio /></LangProvider>);

function item(p: Partial<GeneratedItem>): GeneratedItem {
  return {
    id: "a", kind: "image", model: "nano-banana-pro", prompt: "кот", params: { size: "2K", count: 1 }, status: "processing",
    url: null, live: true, aspect: "9:16", hidden: false, createdAt: new Date().toISOString(), ...p,
  };
}

beforeEach(() => {
  state.list = [];
  state.create = vi.fn();
  state.prepare.mockReset();
});
afterEach(cleanup);

describe("формат из запроса", () => {
  it("явное соотношение важнее слов, слова подбирают формат", () => {
    expect(aspectFromPrompt("уютная кофейня, вертикальный кадр 9:16")).toBe("9:16");
    expect(aspectFromPrompt("обложка 16х9")).toBe("16:9");
    expect(aspectFromPrompt("картинка для сторис")).toBe("9:16");
    expect(aspectFromPrompt("превью для YouTube")).toBe("16:9");
    expect(aspectFromPrompt("квадратная аватарка")).toBe("1:1");
    expect(aspectFromPrompt("слайд для карусели")).toBe("4:5");
    expect(aspectFromPrompt("пин для Pinterest")).toBe("2:3");
    expect(aspectFromPrompt("пост в Telegram")).toBe("3:4");
    expect(aspectFromPrompt("просто кот")).toBeNull();
    expect(aspectFromPrompt("кот 5:7")).toBeNull();
  });
  it("по умолчанию Nano Banana Pro, 2K, 1 шт.; смена модели сбрасывает размер на 1K", () => {
    const d = imageStudioDefaults("кот 9:16");
    expect(d).toMatchObject({ size: "2K", aspect: "9:16", count: 1 });
    const next = imageStudioSwitchModel({ ...d, count: 3 }, contentModel("gpt-image-2"));
    expect(next).toMatchObject({ size: "1K", aspect: "9:16", count: 3 });
  });
  it("цена растёт с количеством и размером", () => {
    const m = contentModel("nano-banana-pro");
    const d = imageStudioDefaults("кот");
    expect(estimateCost(m, { ...d, count: 2 })).toBe(estimateCost(m, d) * 2);
    expect(estimateCost(m, { ...d, size: "4K" })).toBeGreaterThan(estimateCost(m, d));
  });
  it("4K у Nano Banana 2 и Pro уходит провайдеру как resolution", () => {
    for (const id of ["nano-banana-2", "nano-banana-pro"]) {
      const b = buildKieTask({ model: id, prompt: "кот", aspect: "9:16", params: { size: "4K" }, refs: {} });
      expect(b.ok && b.body.input["resolution"]).toBe("4K");
    }
    const lite = buildKieTask({ model: "nano-banana-2-lite", prompt: "кот", aspect: "9:16", params: { size: "4K" }, refs: {} });
    expect(lite.ok && lite.body.input["resolution"]).toBeUndefined();
  });
});

describe("история ленты", () => {
  it("один запуск из нескольких картинок - один ход", () => {
    const t0 = Date.parse("2026-12-13T09:00:00Z");
    const list = [
      item({ id: "1", createdAt: new Date(t0).toISOString() }),
      item({ id: "2", createdAt: new Date(t0 + 1000).toISOString() }),
      item({ id: "3", prompt: "пёс", createdAt: new Date(t0 + 5000).toISOString() }),
      item({ id: "4", kind: "video", createdAt: new Date(t0 + 6000).toISOString() }),
    ];
    const turns = historyTurns(list);
    expect(turns.map((t) => t.ids)).toEqual([["1", "2"], ["3"]]);
    expect(turns[0]!.draft.settings.count).toBe(2);
  });
});

describe("редактор «Картинки» (1.442)", () => {
  it("подготавливает редактируемый текст только из выбранного аккаунта, генерация только по «Создать»", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ImageStudio authorAccounts={[
          { id: "coffee", username: "coffee", platform: "instagram" },
          { id: "bikes", username: "bikes", platform: "instagram" },
          { id: "social", username: "social", platform: "tiktok" },
        ]} />
      </LangProvider>,
    );
    const account = screen.getByTestId("production-author-account") as HTMLSelectElement;
    expect(account.value).toBe("");
    expect([...account.options].map((o) => o.value)).toEqual(["", ":author", "coffee", "bikes"]);
    expect(state.prepare).not.toHaveBeenCalled();
    state.prepare.mockResolvedValue({ ok: true, prompt: "Обложка к посту.\n\nВизуальный стиль: горный велосипед на рассвете." });
    fireEvent.change(account, { target: { value: "bikes" } });
    fireEvent.change(screen.getByTestId("studio-input"), { target: { value: "Обложка к посту" } });
    fireEvent.click(screen.getByTestId("studio-send"));
    const prompt = await screen.findByTestId("studio-card-prompt");
    expect(prompt).toHaveValue("Обложка к посту.\n\nВизуальный стиль: горный велосипед на рассвете.");
    expect(state.prepare).toHaveBeenCalledExactlyOnceWith({ data: { source: { kind: "instagram", accountId: "bikes" }, brief: "Обложка к посту", lang: "ru" } });
    expect(screen.getByTestId("studio-author-source")).toHaveTextContent("@bikes");
    expect(state.create).not.toHaveBeenCalled();
    fireEvent.change(prompt, { target: { value: "Обложка: велосипед в зелёном лесу" } });
    state.create.mockResolvedValue({ ok: true, items: [item({ prompt: "Обложка: велосипед в зелёном лесу" })] });
    fireEvent.click(screen.getByTestId("studio-create"));
    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0]?.[0].data.prompt).toBe("Обложка: велосипед в зелёном лесу");
  });

  it("без Instagram предлагает явный профиль автора и готовит черновик даже без запроса", async () => {
    wrap();
    const account = screen.getByTestId("production-author-account");
    const send = screen.getByTestId("studio-send");
    expect(send).toBeDisabled();
    fireEvent.change(account, { target: { value: ":author" } });
    expect(state.prepare).not.toHaveBeenCalled();
    state.prepare.mockResolvedValue({ ok: true, prompt: "Создай обложку для тренера по плаванию." });
    fireEvent.click(send);
    expect(await screen.findByTestId("studio-card-prompt")).toHaveValue("Создай обложку для тренера по плаванию.");
    expect(state.prepare).toHaveBeenCalledExactlyOnceWith({ data: { source: { kind: "author" }, brief: "", lang: "ru" } });
    expect(state.create).not.toHaveBeenCalled();
  });

  it("запрос -> пересказ и карточка; параметры, цена, «Создать», картинка в ленте и просмотр", async () => {
    wrap();
    const input = screen.getByTestId("studio-input");
    fireEvent.change(input, { target: { value: "Уютная кофейня утром, вертикальный кадр 9:16" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(screen.queryByTestId("studio-card")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    const card = await screen.findByTestId("studio-card");
    expect(state.prepare).not.toHaveBeenCalled();
    expect(screen.getByTestId("studio-restate").textContent).toContain("9:16");
    expect(within(card).getByTestId("studio-chip-model").textContent).toContain("Nano Banana Pro");
    expect(within(card).getByTestId("studio-chip-size").textContent).toContain("2K");
    expect(within(card).getByTestId("studio-chip-aspect").textContent).toContain("9:16");
    expect(within(card).getByTestId("studio-chip-count").textContent).toContain("1");
    expect(within(card).queryByTestId("studio-chip-quality")).toBeNull();
    const cost1 = Number(within(card).getByTestId("studio-cost").textContent);

    // Смена модели: размер 1K; у Lite размер не выбирается.
    fireEvent.click(within(card).getByTestId("studio-chip-model"));
    expect(screen.getByText("Чёткие надписи и текст на картинке")).toBeTruthy();
    fireEvent.click(screen.getByTestId("studio-model-nano-banana-2-lite"));
    expect(within(card).getByTestId("studio-chip-size").textContent).toContain("1K");
    fireEvent.click(within(card).getByTestId("studio-chip-size"));
    expect(screen.getByTestId("studio-size-1K")).toBeTruthy();
    expect(screen.queryByTestId("studio-size-2K")).toBeNull();
    fireEvent.click(screen.getByTestId("studio-size-1K"));
    fireEvent.click(within(card).getByTestId("studio-chip-model"));
    fireEvent.click(screen.getByTestId("studio-model-nano-banana-pro"));

    // Количество 2 - цена вдвое больше цены 1K.
    const cost1k = Number(within(card).getByTestId("studio-cost").textContent);
    expect(cost1k).toBeLessThanOrEqual(cost1);
    fireEvent.click(within(card).getByTestId("studio-chip-count"));
    fireEvent.click(screen.getByTestId("studio-count-2"));
    expect(Number(within(card).getByTestId("studio-cost").textContent)).toBe(cost1k * 2);

    // Формат с подсказкой.
    fireEvent.click(within(card).getByTestId("studio-chip-aspect"));
    expect(screen.getByText("Stories, Reels, TikTok, Shorts")).toBeTruthy();
    fireEvent.click(screen.getByTestId("studio-aspect-4:5"));
    expect(within(card).getByTestId("studio-chip-aspect").textContent).toContain("4:5");

    state.create.mockResolvedValue({
      ok: true,
      items: [item({ id: "g1", aspect: "4:5", prompt: "Уютная кофейня утром, вертикальный кадр 9:16", params: { size: "1K", count: 2 } }), item({ id: "g2", aspect: "4:5", prompt: "Уютная кофейня утром, вертикальный кадр 9:16", params: { size: "1K", count: 2 } })],
    });
    fireEvent.click(within(card).getByTestId("studio-create"));
    await waitFor(() => expect(screen.getByTestId("studio-card").getAttribute("data-phase")).toBe("sent"));
    expect(state.create).toHaveBeenCalledWith({
      data: { model: "nano-banana-pro", prompt: "Уютная кофейня утром, вертикальный кадр 9:16", aspect: "4:5", params: { size: "1K", count: 2 } },
    });
    expect(screen.getAllByTestId("studio-result-pending")).toHaveLength(2);
    expect(screen.queryByTestId("studio-create")).toBeNull();

    // Провайдер закончил: опрос приносит готовые картинки.
    state.list = [
      item({ id: "g1", status: "ready", url: "https://x/1.jpg", aspect: "4:5", prompt: "Уютная кофейня утром, вертикальный кадр 9:16", params: { size: "1K", count: 2 } }),
      item({ id: "g2", status: "ready", url: "https://x/2.jpg", aspect: "4:5", prompt: "Уютная кофейня утром, вертикальный кадр 9:16", params: { size: "1K", count: 2 } }),
    ];
    await waitFor(() => expect(screen.getAllByTestId("studio-result")).toHaveLength(2), { timeout: 6000 });
    fireEvent.click(screen.getAllByTestId("studio-result")[0]!);
    const lb = await screen.findByTestId("studio-lightbox");
    fireEvent.click(within(lb).getByTestId("studio-lightbox-info"));
    const panel = within(lb).getByTestId("studio-lightbox-panel");
    expect(panel.textContent).toContain("Уютная кофейня");
    expect(panel.textContent).toContain("Nano Banana Pro");
    expect(panel.textContent).toContain("4:5");
    expect(within(lb).getByTestId("studio-lightbox-download").getAttribute("href")).toBe("https://x/1.jpg");
    fireEvent.keyDown(lb, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("studio-lightbox")).toBeNull());
  }, 15000);

  it("ошибка подписки: карточка остаётся редактируемой", async () => {
    wrap();
    fireEvent.change(screen.getByTestId("studio-input"), { target: { value: "кот" } });
    fireEvent.click(screen.getByTestId("studio-send"));
    const card = await screen.findByTestId("studio-card");
    state.create.mockResolvedValue({ ok: false, error: "subscription" });
    await act(async () => {
      fireEvent.click(within(card).getByTestId("studio-create"));
    });
    await waitFor(() => expect(screen.getByTestId("studio-card").getAttribute("data-phase")).toBe("draft"));
    expect(within(card).getByTestId("studio-chip-aspect").textContent).toContain("4:5");
  });
});
