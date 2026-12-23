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

function makeApi() {
  let n = 0;
  const api = {
    start: vi.fn(async () => ({ ok: true as const, draft: draft("1111111" + ++n + "-1111-4111-8111-111111111111") })),
    setMode: vi.fn(async ({ id }: { id: string }) => ({ ok: true as const, draft: draft(id) })),
    setHook: vi.fn(async () => ({ ok: true })),
    build: vi.fn(async () => ({ ok: true })),
    generateCaption: vi.fn(async ({ id }: { id: string }) => ({ ok: true, caption: "Описание для " + id.slice(0, 8) })),
    playback: vi.fn(async (id: string) => ({ state: "ready" as const, url: "https://cdn.example.com/out-" + id.slice(0, 8) + ".mp4", outputId: "o-" + id.slice(0, 8) })),
    resolveUrl: vi.fn(async () => "https://example.com/clip.mp4"),
    generateScenarioPackage: vi.fn(async ({ variationSeed }: { variationSeed: number }) => ({
      ok: true, script: { hook: "Хук " + variationSeed, onScreen: "Текст " + variationSeed + "...", caption: "Сценарий " + variationSeed },
    })),
  };
  return api;
}

const videos = [
  { name: "a.mp4", url: "storage://chat-attachments/u1/a.mp4" },
  { name: "b.mp4", url: "storage://chat-attachments/u1/b.mp4" },
];

const playbackSrc = () => (screen.getByTestId("oki-podlozhka-playback") as HTMLVideoElement).getAttribute("src");

async function buildActive() {
  const btn = (await screen.findByTestId("oki-scenario-create-video")) as HTMLButtonElement;
  await waitFor(() => expect(btn.disabled).toBe(false));
  fireEvent.click(btn);
  await screen.findByTestId("oki-podlozhka-playback");
}

describe("переключатель «Видео 1 / Видео 2» у готовых роликов", () => {
  it("показывает свой ролик, описание и ссылку скачивания для каждого видео", async () => {
    const api = makeApi();
    render(<LangProvider><OkiPodlozhkaFlow video={videos[0]!} videos={videos} request="ролик про бизнес" api={api as unknown as PodlozhkaApi} /></LangProvider>);
    await buildActive();
    const first = playbackSrc();
    expect(first).toMatch(/out-11111111\.mp4$/);
    expect(screen.getByTestId("oki-podlozhka-caption").textContent).toContain("Сценарий 1");

    // Переключатель доступен после готовности ролика
    const pick2 = screen.getByTestId("oki-podlozhka-video-pick-1");
    expect(pick2).toBeEnabled();
    fireEvent.click(pick2);
    await buildActive();
    const second = playbackSrc();
    expect(second).toMatch(/out-11111112\.mp4$/);
    expect(second).not.toBe(first);
    expect(screen.getByTestId("oki-podlozhka-caption").textContent).toContain("Сценарий 101");
    expect(screen.getByTestId("oki-podlozhka-download").getAttribute("href") ?? "").toContain("out-11111112");

    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-0"));
    await waitFor(() => expect(playbackSrc()).toBe(first));
    expect(screen.getByTestId("oki-podlozhka-caption").textContent).toContain("Сценарий 1");
    expect(screen.getByTestId("oki-podlozhka-download").getAttribute("href") ?? "").toContain("out-11111111");
    expect(screen.getByTestId("oki-podlozhka-video-pick-0").getAttribute("aria-checked")).toBe("true");
  });

  it("«Создать следующие ролики» запускает новый цикл прямо в чате", async () => {
    const api = makeApi();
    render(<LangProvider><OkiPodlozhkaFlow video={videos[0]!} videos={videos} request="ролик про бизнес" api={api as unknown as PodlozhkaApi} /></LangProvider>);
    await buildActive();
    const next = screen.getByTestId("oki-podlozhka-create-next");
    expect(next.textContent).toMatch(/Создать следующие ролики|Create next reels/);
    fireEvent.click(next);
    await screen.findByTestId("oki-scenario-card");
    expect(screen.queryByTestId("oki-podlozhka-playback")).toBeNull();
    expect(screen.getByTestId("oki-podlozhka-video-pick-1").getAttribute("aria-checked")).toBe("true");
  });
});
