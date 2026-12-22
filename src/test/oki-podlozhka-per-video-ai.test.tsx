import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

const draft = (id: string) => ({
  id, path: "u1/oki-chat/clip.mp4", name: "clip.mp4", size: 1, contentType: "video/mp4", hookText: "x",
  caption: "", codeWord: "", codeWordReward: "", reward: "", status: "draft" as const, failed: false,
  autofillPending: false, batchId: null, lastError: null, builtAt: null, createdAt: "2026-12-22T08:00:00Z",
  updatedAt: "2026-12-22T08:00:00Z", autofillDone: false, style: "scenario" as const,
});

function api(gen?: unknown): PodlozhkaApi {
  let n = 0;
  return {
    start: vi.fn(async () => ({ ok: true as const, draft: draft("1111111" + ++n + "-1111-4111-8111-111111111111") })),
    setMode: vi.fn(async () => ({ ok: true as const, draft: draft("11111111-1111-4111-8111-111111111111") })),
    setHook: vi.fn(async () => ({ ok: true })),
    build: vi.fn(async () => ({ ok: true })),
    playback: vi.fn(async () => ({ state: "pending" as const })),
    resolveUrl: vi.fn(async () => "https://example.com/clip.mp4"),
    ...(gen ? { generateScenarioPackage: gen } : {}),
  } as unknown as PodlozhkaApi;
}

const videos = [
  { name: "a.mp4", url: "storage://chat-attachments/u1/a.mp4" },
  { name: "b.mp4", url: "storage://chat-attachments/u1/b.mp4" },
];
const onScreen = () => (screen.getByTestId("oki-scenario-onscreen") as HTMLTextAreaElement).value;

describe("свой текст от нейросети на каждую подложку", () => {
  it("генерирует сразу для Видео 1, отдельно для Видео 2 и сохраняет текст Видео 1", async () => {
    const gen = vi.fn(async ({ variationSeed }: { variationSeed: number }) => ({
      ok: true,
      script: { hook: "Хук " + variationSeed, onScreen: "Текст для сида " + variationSeed + "...", caption: "Описание " + variationSeed },
    }));
    render(<LangProvider><OkiPodlozhkaFlow video={videos[0]!} videos={videos} request="ролик про бизнес" api={api(gen)} /></LangProvider>);
    await waitFor(() => expect(onScreen()).toBe("Текст для сида 1..."));
    expect(gen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-video-pick-1")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-1"));
    await waitFor(() => expect(onScreen()).toBe("Текст для сида 101..."));
    expect(gen.mock.calls[1]![0].variationSeed).not.toBe(gen.mock.calls[0]![0].variationSeed);
    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-0"));
    await waitFor(() => expect(onScreen()).toBe("Текст для сида 1..."));
    expect(gen).toHaveBeenCalledTimes(2);
  });

  it("берёт заготовку, если генерация недоступна или упала", async () => {
    const bad = vi.fn(async () => { throw new Error("x"); });
    render(<LangProvider><OkiPodlozhkaFlow video={videos[0]!} request="ролик про бизнес" api={api(bad)} /></LangProvider>);
    await waitFor(() => expect(onScreen().length).toBeGreaterThan(20));
    cleanup();
    render(<LangProvider><OkiPodlozhkaFlow video={videos[0]!} request="ролик про бизнес" api={api()} /></LangProvider>);
    await waitFor(() => expect(onScreen().length).toBeGreaterThan(20));
  });
});
