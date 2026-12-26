import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiOverlayFunnelEntry, type OverlayFunnelApi } from "@/components/cabinet/OkiOverlayFunnelEntry";
import type { PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { OKI_SCENARIO_CARDS } from "@/lib/oki-scenario-cards";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

function makeDraft(style: "simple" | "scenario") {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    path: "u1/oki-chat/clip.mp4",
    name: "cafe.mp4",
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
    createdAt: "2026-12-22T08:00:00Z",
    updatedAt: "2026-12-22T08:00:00Z",
    autofillDone: false,
    style,
  };
}

function makeFunnelApi(overrides: Partial<OverlayFunnelApi> = {}): OverlayFunnelApi {
  return {
    list: vi.fn(async () => ({
      ok: true as const,
      items: [
        {
          id: "ov-1",
          fileName: "cafe.mp4",
          filePath: "u1/ov-1.mp4",
          fileSize: 2048,
          contentType: "video/mp4",
          previewUrl: "https://example.com/ov-1.jpg",
          videoUrl: "https://example.com/ov-1.mp4",
          duration: 6.2,
          usedCount: 0,
          lastUsedAt: null,
          createdAt: "2026-12-22T08:00:00Z",
        },
      ],
    })),
    status: vi.fn(async () => ({
      ok: true as const,
      status: {
        plan: "demo" as const,
        uploadsCount: 1,
        uploadsLimit: 5,
        uploadsLeft: 4,
        autogenToday: 0,
        autogenLimit: 0,
        autopilotAvailable: false,
        autopilotOn: false,
      },
    })),
    uploadInit: vi.fn(async () => ({
      ok: true as const,
      overlayId: "ov-2",
      filePath: "u1/ov-2.mp4",
      uploadUrl: "https://example.com/upload",
      token: "tok",
    })),
    uploadFile: vi.fn(async () => true),
    confirm: vi.fn(async () => ({
      ok: true as const,
      overlay: {
        id: "ov-2",
        fileName: "street.mp4",
        filePath: "u1/ov-2.mp4",
        fileSize: 1024,
        contentType: "video/mp4",
        previewUrl: null,
        videoUrl: "https://example.com/ov-2.mp4",
        duration: 5.5,
        usedCount: 0,
        lastUsedAt: null,
        createdAt: "2026-12-22T09:00:00Z",
      },
    })),
    ...overrides,
  };
}

describe("OkiOverlayFunnelEntry - direct Step 1 entry without 4-question brief", () => {
  it("backing-video intro copy no longer asks 4 questions", () => {
    const card = OKI_SCENARIO_CARDS.find((c) => c.id === "backing-video")!;
    expect(card.introReply).not.toMatch(/4 коротких вопроса/i);
    expect(card.demoIntroReply ?? "").not.toMatch(/4 коротких вопроса/i);
  });

  it("opens directly on Step 1 upload/pick -> Step 2 text mode -> Step 3-4 OkiPodlozhkaFlow + upsell", async () => {
    const funnelApi = makeFunnelApi();
    const podlozhkaApi: PodlozhkaApi = {
      start: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setMode: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      playback: vi.fn(async () => ({
        state: "ready" as const,
        url: "https://example.com/ready.mp4",
        outputId: "out-1",
        scheduledFor: null,
      })),
      approveOutput: vi.fn(async () => ({ ok: true })),
      getUpsellStatus: vi.fn(async () => ({
        ok: true,
        status: {
          plan: "demo" as const,
          uploadsCount: 1,
          uploadsLimit: 5,
          uploadsLeft: 4,
          autogenToday: 0,
          autogenLimit: 0,
          autopilotAvailable: false,
          autopilotOn: false,
        },
      })),
      resolveUrl: vi.fn(async () => "https://example.com/ov-1.mp4"),
    };

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiOverlayFunnelEntry api={funnelApi} podlozhkaApi={podlozhkaApi} />
      </LangProvider>,
    );

    // Step 1: immediately shows upload dropzone & existing overlays, NO 4-question quiz
    expect(screen.getByTestId("oki-overlay-funnel-step-1")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-funnel-dropzone")).toBeInTheDocument();
    expect(screen.queryByText(/Вопрос 1 из 4/i)).toBeNull();
    await screen.findByTestId("overlay-funnel-pick-ov-1");
    expect(screen.getByTestId("overlay-funnel-quota")).toHaveTextContent("Загружено 1 из 5 в демо-доступе");

    // Pick existing overlay and advance to Step 2
    fireEvent.click(screen.getByTestId("overlay-funnel-pick-ov-1"));
    fireEvent.click(screen.getByTestId("overlay-funnel-next-mode"));

    // Step 2: выбор типа текста - «Простой» и «Сценарный»
    expect(screen.getByTestId("oki-overlay-funnel-step-2")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-funnel-mode-simple")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-funnel-mode-scenario")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("overlay-funnel-start-generation"));

    // Step 3: OkiPodlozhkaFlow starts with overlay://ov-1 and shows scenario card
    await screen.findByTestId("oki-scenario-card");
    expect(podlozhkaApi.start).toHaveBeenCalledWith(expect.objectContaining({ chatPath: "overlay://ov-1", style: "scenario" }));

    // Step 4: Create video -> ready reel + upsell card
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    // Карточка апселла после готового ролика убрана в #931 - проверяем готовый ролик.
    await screen.findByTestId("oki-podlozhka-ready-card");
  });
});
