import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { OKI_SCENARIO_CARDS } from "@/lib/oki-scenario-cards";
import { LangProvider } from "@/lib/i18n";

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
    createdAt: "2026-12-22T08:00:00Z",
    updatedAt: "2026-12-22T08:00:00Z",
    autofillDone: false,
    style,
  };
}

describe("OKI «Видео с подложкой» scenario funnel & upsell", () => {
  it("offers simple and scenario text types in OKI_SCENARIO_CARDS backing-video", () => {
    const card = OKI_SCENARIO_CARDS.find((c) => c.id === "backing-video");
    expect(card).toBeDefined();
    const modeStep = card!.steps.find((s) => s.id === "text_mode");
    expect(modeStep).toBeDefined();
    expect(modeStep!.options.map((o) => o.label)).toEqual(["Сценарный", "Простой"]);
  });

  it("renders in-chat scenario card without redirect and shows upsell card after render is ready", async () => {
    const onOpenSubscription = vi.fn();
    const api: PodlozhkaApi = {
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
      resolveUrl: vi.fn(async () => "https://example.com/clip.mp4"),
    };

    render(
      <LangProvider>
        <OkiPodlozhkaFlow
          video={{ name: "clip.mp4", url: "storage://chat-attachments/u1/clip.mp4" }}
          request="сценарный ролик про бизнес"
          api={api}
          onOpenSubscription={onOpenSubscription}
        />
      </LangProvider>,
    );

    // Step 3: scenario card directly inside chat (no redirect to Контент-завод)
    const scenarioCard = await screen.findByTestId("oki-scenario-card");
    expect(scenarioCard).toBeInTheDocument();
    expect(screen.queryByTestId("oki-podlozhka-prepare")).toBeNull();
    const onScreen = screen.getByTestId("oki-scenario-onscreen") as HTMLTextAreaElement;
    const caption = screen.getByTestId("oki-scenario-description") as HTMLTextAreaElement;
    expect(onScreen.value.length).toBeGreaterThanOrEqual(200);
    expect(caption.value.length).toBeGreaterThanOrEqual(1400);

    // Step 4: create video -> ready reel + upsell card
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));

    const upsell = await screen.findByTestId("oki-overlay-upsell-card");
    expect(upsell).toHaveTextContent("1 690 ₽");
    expect(upsell).toHaveTextContent("3 автосоздания в день");
    expect(upsell).toHaveTextContent("4 990 ₽");
    expect(upsell).toHaveTextContent("10 автосозданий в день");
    fireEvent.click(screen.getByTestId("oki-overlay-upsell-cta"));
    expect(onOpenSubscription).toHaveBeenCalledTimes(1);
  });
});
