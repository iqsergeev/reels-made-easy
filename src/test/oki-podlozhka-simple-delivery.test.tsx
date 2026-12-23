import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiOverlayFunnelEntry, type OverlayFunnelApi } from "@/components/cabinet/OkiOverlayFunnelEntry";
import type { PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { LangProvider } from "@/lib/i18n";
import { chatBackingPath } from "@/lib/podlozhka-project";
import { buildOverlayHooksPrompt } from "@/lib/oki-overlay-hooks";

afterEach(cleanup);

const draft = (style: "simple" | "scenario") => ({
  id: "11111111-1111-4111-8111-111111111111", path: "u1/oki-chat/clip.mp4", name: "cafe.mp4", size: 1024,
  contentType: "video/mp4", hookText: "Хук", caption: "", codeWord: "", codeWordReward: "", reward: "",
  status: "draft" as const, failed: false, autofillPending: false, batchId: null, lastError: null, builtAt: null,
  createdAt: "2026-12-22T08:00:00Z", updatedAt: "2026-12-22T08:00:00Z", autofillDone: false, style,
});
const status = { plan: "demo" as const, uploadsCount: 1, uploadsLimit: 5, uploadsLeft: 4, autogenToday: 0, autogenLimit: 0, autopilotAvailable: false, autopilotOn: false };
const funnelApi = (): OverlayFunnelApi => ({
  list: vi.fn(async () => ({ ok: true as const, items: [{ id: "ov-1", fileName: "Мой ролик.mp4", filePath: "u1/ov-1.mp4", fileSize: 2048, contentType: "video/mp4", previewUrl: null, videoUrl: "https://example.com/ov-1.mp4", duration: 6, usedCount: 0, lastUsedAt: null, createdAt: "2026-12-22T08:00:00Z" }] })),
  status: vi.fn(async () => ({ ok: true as const, status })),
  uploadInit: vi.fn(async () => ({ ok: true as const, overlayId: "x", filePath: "x", uploadUrl: "x", token: "x" })),
  uploadFile: vi.fn(async () => true),
  confirm: vi.fn(async () => ({ ok: false as const, error: "x" })),
} as unknown as OverlayFunnelApi);

describe("«Простые» подложки", () => {
  it("остаётся в simple, показывает выбор подачи и передаёт её в генерацию хуков", async () => {
    const generateHooks = vi.fn(async () => ({ ok: true, hooks: ["А", "Б", "В"] }));
    const api: PodlozhkaApi = {
      start: vi.fn(async ({ style }) => ({ ok: true as const, draft: draft(style) })),
      setMode: vi.fn(async ({ style }) => ({ ok: true as const, draft: draft(style) })),
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      generateHooks,
      resolveUrl: vi.fn(async () => "https://example.com/ov-1.mp4"),
    };
    render(<LangProvider initialLang="ru" initialSource="saved"><OkiOverlayFunnelEntry api={funnelApi()} podlozhkaApi={api} /></LangProvider>);
    fireEvent.click(await screen.findByTestId("overlay-funnel-pick-ov-1"));
    fireEvent.click(screen.getByTestId("overlay-funnel-next-mode"));
    fireEvent.click(screen.getByTestId("overlay-funnel-mode-simple"));
    expect(screen.getByTestId("overlay-funnel-delivery-niche")).toHaveTextContent("По твоей нише");
    expect(screen.getByTestId("overlay-funnel-delivery-anecdote")).toHaveTextContent("Анекдот");
    expect(screen.getByTestId("overlay-funnel-delivery-thought")).toHaveTextContent("Простая мысль");
    fireEvent.click(screen.getByTestId("overlay-funnel-delivery-anecdote"));
    fireEvent.click(screen.getByTestId("overlay-funnel-start-generation"));
    await waitFor(() => expect(api.start).toHaveBeenCalledWith(expect.objectContaining({ style: "simple" })));
    expect(api.start).not.toHaveBeenCalledWith(expect.objectContaining({ style: "scenario" }));
    await waitFor(() => expect(generateHooks).toHaveBeenCalledWith(expect.objectContaining({ delivery: "anecdote" })));
    expect(screen.queryByTestId("oki-scenario-card")).toBeNull();
    expect(await screen.findByTestId("oki-simple-card")).toBeInTheDocument();
    expect(screen.getByTestId("oki-simple-create-video")).toBeEnabled();
    expect(screen.queryByText(/подготовить подложку к сборке/i)).toBeNull();
  });

  it("путь в Storage только ASCII даже для кириллического имени", () => {
    const p = chatBackingPath("u1", "Мой ролик 1.mp4", 1, "ab");
    expect(p).toMatch(/^[A-Za-z0-9._\/-]+$/);
    expect(p.endsWith(".mp4")).toBe(true);
  });

  it("подача попадает в промпт хуков", () => {
    expect(buildOverlayHooksPrompt({ request: "x", lang: "ru", delivery: "thought" }).input).toMatch(/жизненная мысль/);
  });

  it("режим «Анекдот» на серьёзную тему («Одиночество») жёстко включает юмор без грусти и драмы", () => {
    const prompt = buildOverlayHooksPrompt({
      request: "простой ролик - жизненный анекдот про одиночество",
      lang: "ru",
      delivery: "anecdote",
    });
    expect(prompt.instructions).toContain("РЕЖИМ ЮМОР / АНЕКДОТ");
    expect(prompt.instructions).toMatch(/СТРОГО ЗАПРЕЩЕНЫ грусть, драма, тоска, меланхолия/);
    expect(prompt.input).not.toContain("—");
    expect(prompt.input).toMatch(/без грусти, драмы и лирики/);
  });
});
