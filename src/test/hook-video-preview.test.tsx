import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { PodlozhkaPreview } from "@/components/cabinet/PodlozhkaPreview";
import { LangProvider } from "@/lib/i18n";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

afterEach(cleanup);

function makeDraft(style: "simple" | "scenario") {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    path: "u1/oki-chat/clip.mp4",
    name: "clip.mp4",
    size: 1024,
    contentType: "video/mp4",
    hookText: "Тестовый хук",
    caption: "",
    codeWord: "",
    codeWordReward: "",
    reward: "",
    status: "draft" as const,
    failed: false,
    autofillPending: false,
    batchId: null,
    lastError: null,
    builtAt: null,
    createdAt: "2026-12-23T05:00:00Z",
    updatedAt: "2026-12-23T05:00:00Z",
    autofillDone: false,
    style,
  };
}

function makeApi(): PodlozhkaApi {
  return {
    start: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
    setMode: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
    setHook: vi.fn(async () => ({ ok: true })),
    build: vi.fn(async () => ({ ok: true })),
    resolveUrl: vi.fn(async (ref) => (ref ? "https://cdn.example/" + ref.replace(/[^a-z0-9]/gi, "") + ".mp4" : null)),
  };
}

describe("Живое 9:16 превью хука поверх видео перед генерацией", () => {
  it("в OkiPodlozhkaFlow показывает 9:16 превью поверх видео и обновляет текст и кадр на лету", async () => {
    const api = makeApi();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiPodlozhkaFlow
          video={{
            name: "first.mp4",
            url: "overlay://ov-1",
            directVideoUrl: "https://cdn.example/first.mp4",
            posterUrl: "https://cdn.example/first.jpg",
          }}
          videos={[
            {
              name: "first.mp4",
              url: "overlay://ov-1",
              directVideoUrl: "https://cdn.example/first.mp4",
              posterUrl: "https://cdn.example/first.jpg",
            },
            {
              name: "second.mp4",
              url: "overlay://ov-2",
              directVideoUrl: "https://cdn.example/second.mp4",
              posterUrl: "https://cdn.example/second.jpg",
            },
          ]}
          request="сценарный ролик про продажи"
          api={api}
        />
      </LangProvider>,
    );

    const preview = await screen.findByTestId("oki-podlozhka-preview");
    expect(preview.getAttribute("data-mode")).toBe("scenario");
    await waitFor(() => {
      expect(preview.querySelector("video")?.getAttribute("src")).toBe("https://cdn.example/first.mp4");
    });
    expect(preview.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/first.jpg");

    const editor = screen.getByTestId("oki-scenario-onscreen") as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: "Новый живой хук поверх кадра..." } });
    const overlayText = screen.getByTestId("workshop-scenario-overlay").textContent ?? "";
    expect(overlayText).toContain("Новый живой хук");
    expect(overlayText).toContain("поверх кадра...");

    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-1"));
    await waitFor(() => {
      expect(preview.querySelector("video")?.getAttribute("src")).toBe("https://cdn.example/second.mp4");
    });
    expect(preview.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/second.jpg");
  });

  it("PodlozhkaPreview оставляет постер при ошибке загрузки video, чтобы в Safari не было чёрного квадрата", () => {
    render(
      <PodlozhkaPreview
        videoUrl="https://cdn.example/clip.mp4"
        posterUrl="https://cdn.example/clip.jpg"
        text="Проверка позиции текста"
        mode="simple"
        textStyle={{ position: "top", background: "dark", align: "center" }}
        testId="safari-preview"
      />,
    );

    const wrap = screen.getByTestId("safari-preview");
    const video = wrap.querySelector("video")!;
    expect(video).toBeTruthy();
    expect(wrap.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/clip.jpg");
    expect(screen.getByTestId("safari-preview-plate").getAttribute("data-position")).toBe("top");

    fireEvent.error(video);
    expect(wrap.querySelector("video")).toBeNull();
    expect(wrap.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/clip.jpg");
    expect(screen.getByTestId("safari-preview-hook").textContent).toBe("Проверка позиции\nтекста");
  });

  it("NativeBackingWizard не скрывает превью на мобильных на шаге выбора хуков", () => {
    const src = readFileSync("src/components/cabinet/NativeBackingWizard.tsx", "utf8");
    const idx = src.indexOf('data-testid="native-backing-preview"');
    expect(idx).toBeGreaterThan(-1);
    const snippet = src.slice(Math.max(0, idx - 220), idx + 80);
    expect(snippet).not.toContain("hidden sm:block");
  });
});
