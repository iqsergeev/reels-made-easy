import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { clampVideoSettings, defaultVideoSettings, hintsFromPrompt, slotsFor, videoPrice, videosLeft } from "@/lib/video-studio";
import { buildKieTask } from "@/lib/kie-client.server";
import { videoStudioRu } from "@/lib/video-studio-copy";

const create = vi.fn();
vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: [] }),
  createGeneration: (a: unknown) => create(a),
  setGeneratedHidden: async () => ({ ok: true }),
}));
vi.mock("@/lib/credits.functions", () => ({ getMyCredits: async () => ({ ok: true, credits: { balance: 500, allowance: 2500, periodEnd: "" } }) }));
vi.mock("@/lib/video-studio.functions", () => ({
  expandVideoPrompt: async () => ({ ok: true, ai: true, reply: "Один плавный кадр на 6 с, 9:16. Проверь карточку и нажми «Создать».", prompt: "A single continuous shot in a quiet cafe" }),
}));

import { VideoStudio } from "@/components/cabinet/VideoStudio";

beforeEach(() => {
  window.localStorage.clear();
  create.mockReset();
});
afterEach(cleanup);

const wrap = () => render(<LangProvider initialLang="ru" initialSource="saved"><VideoStudio /></LangProvider>);

describe("«Видео с нейросетями» (1.443)", () => {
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
});
