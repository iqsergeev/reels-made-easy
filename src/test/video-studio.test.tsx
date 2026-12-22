import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { VIDEO_STUDIO_DEFAULT_MODEL, VIDEO_STUDIO_MODELS, clampVideoSettings, defaultVideoSettings, hintsFromPrompt, slotsFor, soundSupported, videoPrice, videosLeft } from "@/lib/video-studio";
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

  it("Muse Video 2.0: в списке моделей, 4-30 с, 720p, звук всегда встроен, дефолт остался seedance-2-fast", () => {
    expect(VIDEO_STUDIO_MODELS).toContain("muse-video-2");
    expect(VIDEO_STUDIO_DEFAULT_MODEL).toBe("seedance-2-fast");
    expect(defaultVideoSettings("утренняя кофейня").model).toBe("seedance-2-fast");
    expect(soundSupported("muse-video-2")).toBe(false);
    expect(slotsFor("muse-video-2")).toEqual(["firstFrame", "imageRefs", "videoRefs", "audioRefs"]);

    const clamped = clampVideoSettings({ model: "muse-video-2", duration: 45, aspect: "21:9", quality: "4K", sound: false });
    expect(clamped).toEqual({ model: "muse-video-2", duration: 30, aspect: "21:9", quality: "720p", sound: true });
    expect(clampVideoSettings({ model: "muse-video-2", duration: 2, aspect: "bad", quality: "1080p", sound: false })).toEqual({
      model: "muse-video-2",
      duration: 4,
      aspect: "9:16",
      quality: "720p",
      sound: true,
    });

    expect(videoPrice({ model: "muse-video-2", duration: 6, aspect: "9:16", quality: "720p", sound: true })).toBe(20);
    expect(videoPrice({ model: "muse-video-2", duration: 10, aspect: "9:16", quality: "720p", sound: true })).toBe(33);
    expect(videoPrice({ model: "muse-video-2", duration: 30, aspect: "9:16", quality: "720p", sound: true })).toBe(100);
  });

  it("Seedance 2.6: в конце списка, не по умолчанию, 4-30 с, 720p/1080p/4K, звук и расчёт цены", () => {
    expect(VIDEO_STUDIO_MODELS.at(-1)).toBe("seedance-2-6");
    expect(VIDEO_STUDIO_DEFAULT_MODEL).not.toBe("seedance-2-6");
    expect(soundSupported("seedance-2-6")).toBe(true);
    expect(slotsFor("seedance-2-6")).toEqual(["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]);

    const clamped = clampVideoSettings({ model: "seedance-2-6", duration: 45, aspect: "21:9", quality: "4K", sound: false });
    expect(clamped).toEqual({ model: "seedance-2-6", duration: 30, aspect: "21:9", quality: "4K", sound: false });
    expect(clampVideoSettings({ model: "seedance-2-6", duration: 2, aspect: "bad", quality: "480p", sound: true })).toEqual({
      model: "seedance-2-6",
      duration: 4,
      aspect: "9:16",
      quality: "720p",
      sound: true,
    });

    expect(videoPrice({ model: "seedance-2-6", duration: 6, aspect: "9:16", quality: "720p", sound: true })).toBe(103);
    expect(videoPrice({ model: "seedance-2-6", duration: 6, aspect: "9:16", quality: "1080p", sound: true })).toBe(258);
    expect(videoPrice({ model: "seedance-2-6", duration: 6, aspect: "9:16", quality: "4K", sound: true })).toBe(517);
  });

  it("длительность и формат из текста запроса", () => {
    expect(hintsFromPrompt("видео 9:16 на 10 секунд")).toEqual({ duration: 10, aspect: "9:16" });
    expect(hintsFromPrompt("горизонтальное для ютуба")).toEqual({ aspect: "16:9" });
  });

  it("тексты: только короткое тире, без сторонних названий", () => {
    const all = JSON.stringify(videoStudioRu) + videoStudioRu.priceTip(1, 2) + videoStudioRu.restate(6, "9:16");
    expect(all).not.toMatch(/[\u2014\u2013]/);
    expect(all).not.toMatch(/kie|grok|xai|virale|chatplace/i);
    expect(videoStudioRu.emptyLead).not.toMatch(/карточк/i);
  });

  it("поток: запрос сразу запускает генерацию, без карточки и без «Проверь карточку»", async () => {
    create.mockResolvedValue({ ok: true, item: { id: "11111111-1111-1111-1111-111111111111", kind: "video", model: "seedance-2-fast", prompt: "p", params: {}, status: "processing", url: null, live: true, aspect: "9:16", hidden: false, createdAt: new Date().toISOString() }, items: [], stub: false });
    wrap();
    expect(screen.getByTestId("video-studio-empty")).toBeTruthy();
    fireEvent.change(screen.getByTestId("video-composer-input"), { target: { value: "утренняя кофейня, пар над чашкой" } });
    fireEvent.submit(screen.getByTestId("video-composer"));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(screen.queryByTestId("video-card")).toBeNull();
    expect(screen.queryByText(/Проверь карточку/)).toBeNull();
    expect(screen.queryByTestId("video-new-chat")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("video-pending")).toBeTruthy());
    const arg = create.mock.calls[0]![0] as { data: { model: string; aspect: string; prompt: string; params: Record<string, unknown> } };
    expect(arg.data.prompt).toContain("quiet cafe");
    expect(arg.data).toMatchObject({ model: "seedance-2-fast", aspect: "9:16", params: { duration: 6, quality: "720p", sound: false } });
  });

  it("открытие экрана не показывает прошлый чат из браузера", () => {
    window.localStorage.setItem("xreels:video-studio:v1", JSON.stringify([{ id: "old", user: "Test", reply: "Видео на 6 с, 9:16. Проверь карточку и нажми «Создать».", prompt: "Test", settings: { model: "seedance-2-fast", duration: 6, aspect: "9:16", quality: "720p", sound: false }, refs: {}, state: "draft" }]));
    wrap();
    expect(screen.getByTestId("video-studio-empty")).toBeTruthy();
    expect(screen.queryByText("Test")).toBeNull();
    expect(screen.queryByText(/Проверь карточку/)).toBeNull();
    expect(screen.queryByTestId("video-card")).toBeNull();
  });
  it("на экране генерации видео нет блока «Черновик из базы знаний о тебе»; дублирующих шаблонов нет, поле ввода на месте", () => {
    render(<LangProvider initialLang="ru" initialSource="saved"><VideoStudio authorAccounts={[{ id: "coffee", username: "coffee", platform: "instagram" }]} /></LangProvider>);
    expect(screen.queryByText("Черновик из базы знаний о тебе")).toBeNull();
    expect(screen.queryByTestId("production-author-account")).toBeNull();
    expect(screen.queryByTestId("production-video-memory-prepare")).toBeNull();
    expect(screen.queryByTestId("video-templates")).toBeNull();
    expect(screen.getByTestId("video-composer")).toBeTruthy();
    expect(memory.prepare).not.toHaveBeenCalled();
  });


});
