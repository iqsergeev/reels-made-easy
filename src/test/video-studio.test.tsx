import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { clampVideoSettings, defaultVideoSettings, hintsFromPrompt, slotsFor, videoPrice, videosLeft } from "@/lib/video-studio";
import { buildKieTask } from "@/lib/kie-client.server";
import { videoStudioRu } from "@/lib/video-studio-copy";

const create = vi.fn();
const memory = vi.hoisted(() => ({ prepare: vi.fn(), expand: vi.fn() }));
vi.mock("@/lib/production-video-memory.functions", () => ({
  prepareVideoMemory: (arg: unknown) => memory.prepare(arg),
}));
vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: [] }),
  createGeneration: (a: unknown) => create(a),
  setGeneratedHidden: async () => ({ ok: true }),
}));
vi.mock("@/lib/credits.functions", () => ({ getMyCredits: async () => ({ ok: true, credits: { balance: 500, allowance: 2500, periodEnd: "" } }) }));
vi.mock("@/lib/video-studio.functions", () => ({
  expandVideoPrompt: async (...args: unknown[]) => (memory.expand(...args), { ok: true, ai: true, reply: "Один плавный кадр на 6 с, 9:16. Проверь карточку и нажми «Создать».", prompt: "A single continuous shot in a quiet cafe" }),
}));

import { VideoStudio } from "@/components/cabinet/VideoStudio";

beforeEach(() => {
  window.localStorage.clear();
  create.mockReset();
  memory.prepare.mockReset();
  memory.expand.mockReset();
});
afterEach(cleanup);

const wrap = () => render(<LangProvider initialLang="ru" initialSource="saved"><VideoStudio /></LangProvider>);

describe("«Видео с нейросетями» (1.443)", () => {
  it("клик по стартовой подсказке только подставляет промпт в поле и фокусирует его, без автоотправки", async () => {
    wrap();
    const ex = (await screen.findAllByTestId("video-example"))[0]!;
    const label = ex.textContent ?? "";
    fireEvent.click(ex);
    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(input.value).toBe(label);
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(memory.expand).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("video-example").length).toBeGreaterThan(0);
  });

  it("цена: опора 50 кредитов = Fast 6 с 720p, растёт с длительностью и качеством", () => {
    const fast = defaultVideoSettings("кофейня");
    expect(fast).toEqual({ model: "seedance-2-fast", duration: 6, aspect: "9:16", quality: "720p", sound: false });
    expect(videoPrice(fast)).toBe(50);
    expect(videoPrice({ ...fast, duration: 12 })).toBe(100);
    const pro = clampVideoSettings({ ...fast, model: "seedance-2-pro", quality: "4K" });
    expect(videoPrice(pro)).toBeGreaterThan(videoPrice({ ...pro, quality: "1080p" }));
    expect(videoPrice({ ...fast, model: "seedance-2-mini" })).toBeLessThan(50);
    expect(videosLeft(500, 50)).toBe(10);
  });

  it("Omni Flash: 4-10 с, без 1:1, без звука, без конечного кадра и аудио", () => {
    const s = clampVideoSettings({ model: "google-omni-flash", duration: 15, aspect: "1:1", quality: "1080p", sound: true });
    expect(s).toEqual({ model: "google-omni-flash", duration: 10, aspect: "9:16", quality: "720p", sound: false });
    expect(slotsFor("google-omni-flash")).toEqual(["firstFrame", "imageRefs"]);
    expect(slotsFor("seedance-2-fast")).toEqual(["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]);
    const r = buildKieTask({ model: "google-omni-flash", prompt: "p", aspect: "9:16", params: { duration: 12 }, refs: {} });
    expect(r.ok && r.body.input["duration"]).toBe(10);
    const s25 = clampVideoSettings({ model: "seedance-2-5", duration: 30, aspect: "1:1", quality: "4K", sound: true });
    expect(s25.quality).toBe("720p");
    expect(s25.duration).toBe(30);
  });

  it("HappyWan и HappyWan Prime: 2-45 с, 480p-1080p/4K, звук и расчёт цены", () => {
    const hw = clampVideoSettings({ model: "happywan", duration: 45, aspect: "9:16", quality: "4K", sound: true });
    expect(hw).toEqual({ model: "happywan", duration: 45, aspect: "9:16", quality: "720p", sound: true });
    const hwPrime = clampVideoSettings({ model: "happywan-prime", duration: 30, aspect: "9:16", quality: "4K", sound: true });
    expect(hwPrime).toEqual({ model: "happywan-prime", duration: 30, aspect: "9:16", quality: "4K", sound: true });
    expect(slotsFor("happywan")).toEqual(["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]);
    expect(slotsFor("happywan-prime")).toEqual(["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]);

    // 6 с: HappyWan 480p (33) < 720p (67) < 1080p (133); Prime 720p (93) < 1080p (187) < 4K (373)
    expect(videoPrice({ model: "happywan", duration: 6, aspect: "9:16", quality: "480p", sound: true })).toBe(33);
    expect(videoPrice({ model: "happywan", duration: 6, aspect: "9:16", quality: "720p", sound: true })).toBe(67);
    expect(videoPrice({ model: "happywan", duration: 6, aspect: "9:16", quality: "1080p", sound: true })).toBe(133);
    expect(videoPrice({ model: "happywan", duration: 30, aspect: "9:16", quality: "720p", sound: true })).toBe(333);
    expect(videoPrice({ model: "happywan-prime", duration: 6, aspect: "9:16", quality: "480p", sound: true })).toBe(47);
    expect(videoPrice({ model: "happywan-prime", duration: 6, aspect: "9:16", quality: "720p", sound: true })).toBe(93);
    expect(videoPrice({ model: "happywan-prime", duration: 6, aspect: "9:16", quality: "1080p", sound: true })).toBe(187);
    expect(videoPrice({ model: "happywan-prime", duration: 6, aspect: "9:16", quality: "4K", sound: true })).toBe(373);
  });

  it("длительность и формат из текста запроса", () => {
    expect(hintsFromPrompt("видео 9:16 на 10 секунд")).toEqual({ duration: 10, aspect: "9:16" });
    expect(hintsFromPrompt("горизонтальное для ютуба")).toEqual({ aspect: "16:9" });
  });

  it("тексты: только короткое тире, без сторонних названий", () => {
    const all = JSON.stringify(videoStudioRu) + videoStudioRu.priceTip(1, 2) + videoStudioRu.restate(6, "9:16");
    expect(all).not.toMatch(/[\u2014\u2013]/);
    expect(all).not.toMatch(/kie|grok|xai|virale|chatplace/i);
  });

  it("поток: запрос -> карточка с подробным промптом -> «Создать» -> сводка и заглушка", async () => {
    create.mockResolvedValue({ ok: true, item: { id: "11111111-1111-1111-1111-111111111111", kind: "video", model: "seedance-2-fast", prompt: "p", params: {}, status: "processing", url: null, live: true, aspect: "9:16", hidden: false, createdAt: new Date().toISOString() }, items: [], stub: false });
    wrap();
    expect(screen.getByTestId("video-studio-empty")).toBeTruthy();
    fireEvent.change(screen.getByTestId("video-composer-input"), { target: { value: "утренняя кофейня, пар над чашкой" } });
    fireEvent.submit(screen.getByTestId("video-composer"));
    await waitFor(() => expect(screen.getByTestId("video-card")).toBeTruthy());
    expect((screen.getByTestId("video-card-prompt") as HTMLTextAreaElement).value).toContain("quiet cafe");
    expect(screen.getByTestId("video-chip-model").textContent).toContain("Seedance 2.0 Fast");
    expect(screen.getByTestId("video-price").textContent).toContain("50");
    await waitFor(() => expect(screen.getByTestId("video-price-tip").textContent).toContain("хватит ещё на 10 видео"));
    for (const s of ["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]) expect(screen.getByTestId("video-slot-" + s)).toBeTruthy();
    fireEvent.click(screen.getByTestId("video-create"));
    await waitFor(() => expect(screen.getByTestId("video-card-summary")).toBeTruthy());
    expect(screen.getByTestId("video-pending")).toBeTruthy();
    const arg = create.mock.calls[0]![0] as { data: { model: string; aspect: string; params: Record<string, unknown> } };
    expect(arg.data).toMatchObject({ model: "seedance-2-fast", aspect: "9:16", params: { duration: 6, quality: "720p", sound: false } });
  });
  it("подсказку даёт только точный Instagram; текст редактируется до платной генерации и не сохраняется в localStorage", async () => {
    const accounts = [
      { id: "coffee", username: "coffee", platform: "instagram" as const },
      { id: "garden", username: "garden", platform: "instagram" as const },
      { id: "tiktok", username: "cooking", platform: "tiktok" as const },
    ];
    memory.prepare.mockResolvedValue({ ok: true, text: "Утро в кофейне", headlines: [] });
    create.mockResolvedValue({ ok: false, error: "limit" });
    render(<LangProvider initialLang="ru" initialSource="saved"><VideoStudio authorAccounts={accounts} /></LangProvider>);
    const details = screen.getByTestId("production-video-memory");
    fireEvent.click(details.querySelector("summary")!);
    const picker = screen.getByTestId("production-author-account");
    const prepare = screen.getByTestId("production-video-memory-prepare") as HTMLButtonElement;
    expect(prepare.disabled).toBe(true);
    expect(memory.prepare).not.toHaveBeenCalled();
    expect(picker.textContent).not.toContain("cooking");
    fireEvent.change(picker, { target: { value: "coffee" } });
    fireEvent.click(prepare);
    const prompt = await screen.findByTestId("video-card-prompt") as HTMLTextAreaElement;
    expect(prompt.value).toBe("Утро в кофейне");
    expect(memory.prepare.mock.calls[0]?.[0]).toMatchObject({ data: { source: { kind: "instagram", accountId: "coffee" }, format: "video" } });
    expect(memory.expand).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(prompt, { target: { value: "Моя финальная правка" } });
    fireEvent.change(picker, { target: { value: "garden" } });
    expect(screen.queryByTestId("video-card-prompt")).toBeNull();
    expect(window.localStorage.getItem("xreels:video-studio:v1")).not.toContain("Моя финальная правка");
    fireEvent.change(picker, { target: { value: "coffee" } });
    expect((screen.getByTestId("video-card-prompt") as HTMLTextAreaElement).value).toBe("Моя финальная правка");
    fireEvent.click(screen.getByTestId("video-create"));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ prompt: "Моя финальная правка" }) })));
  });

  it("старый ответ после смены источника не проставляется; профиль автора только по явному выбору", async () => {
    let finish!: (result: unknown) => void;
    memory.prepare.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    render(<LangProvider initialLang="ru" initialSource="saved"><VideoStudio authorAccounts={[{ id: "older", username: "older", platform: "instagram" }]} /></LangProvider>);
    fireEvent.click(screen.getByText("Черновик из Памяти"));
    const picker = screen.getByTestId("production-author-account");
    const prepare = screen.getByTestId("production-video-memory-prepare");
    fireEvent.change(picker, { target: { value: "older" } });
    fireEvent.click(prepare);
    fireEvent.change(picker, { target: { value: ":author" } });
    await act(async () => finish({ ok: true, text: "Не для этого источника", headlines: [] }));
    expect(screen.queryByTestId("video-card-prompt")).toBeNull();
    memory.prepare.mockResolvedValue({ ok: false });
    fireEvent.click(prepare);
    expect(await screen.findByText("Сначала подтверди профиль автора в «Памяти».")).toBeTruthy();
    expect(memory.prepare.mock.calls[1]?.[0]).toMatchObject({ data: { source: { kind: "author" } } });
    expect(create).not.toHaveBeenCalled();
  });

});
