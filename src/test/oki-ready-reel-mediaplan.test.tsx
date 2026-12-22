import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, OkiRestoredPodlozhka, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { buildReadyReelSuggestions, formatReadyReelPlanError } from "@/lib/oki-ready-reel-suggestions";
import { draftFromRow } from "@/lib/workshop-drafts";
import type { WorkshopPlayback } from "@/lib/workshop-drafts.functions";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

afterEach(cleanup);

function makeDraft() {
  return draftFromRow({
    id: "11111111-1111-4111-8111-111111111111",
    object_path: "u1/oki-chat/a.mp4",
    file_name: "reel.mp4",
    file_size: 1000,
    content_type: "video/mp4",
    hook_text: "Три года назад это казалось невозможным.",
    caption: "",
    code_word: "",
    code_word_reward: "",
    status: "draft",
    batch_id: null,
    last_error: null,
    built_at: null,
    created_at: "2026-12-19T05:00:00Z",
    reel_style: "simple",
  });
}

function makeApi(overrides: Partial<PodlozhkaApi> = {}) {
  return {
    start: vi.fn(async () => ({ ok: true as const, draft: makeDraft() })),
    setMode: vi.fn(async () => ({ ok: true as const, draft: makeDraft() })),
    setHook: vi.fn(async () => ({ ok: true })),
    setCaption: vi.fn(async () => ({ ok: true as const, draft: makeDraft() })),
    build: vi.fn(async () => ({ ok: true })),
    playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    planToMediaPlan: vi.fn(async () => ({ ok: true as const, scheduledFor: "2026-12-20T07:00:00.000Z" })),
    resolveUrl: vi.fn(async () => "https://media.example.test/source.mp4"),
    ...overrides,
  };
}

describe("buildReadyReelSuggestions", () => {
  it("builds Russian next-step chips before and after placing in the media plan", () => {
    const before = buildReadyReelSuggestions({
      lang: "ru",
      planned: false,
      hookText: "Три года назад это казалось невозможным.",
      canOpenMediaPlan: true,
    });
    expect(before.map((x) => x.id)).toEqual(["caption", "alt-hooks", "next-reel", "open-mediaplan"]);
    expect(before[0]!.kind).toBe("prompt");
    if (before[0]!.kind === "prompt") {
      expect(before[0]!.prompt).toContain("Три года назад это казалось невозможным.");
    }

    const after = buildReadyReelSuggestions({
      lang: "ru",
      planned: true,
      hookText: "Три года назад это казалось невозможным.",
      canOpenMediaPlan: true,
    });
    expect(after.map((x) => x.id)).toEqual(["caption", "alt-hooks", "week-plan"]);

    for (const item of [...before, ...after]) {
      const text = item.kind === "prompt" ? `${item.label} ${item.prompt}` : item.label;
      expect(text).not.toMatch(/—|Цех|тариф|Zernio|Grok|xreels\.fun/i);
    }
  });

  it("formats media plan errors in Russian without long dashes", () => {
    expect(formatReadyReelPlanError("full", "ru")).toContain("нет свободных слотов");
    expect(formatReadyReelPlanError("save", "ru")).toContain("Попробуй ещё раз");
    expect(formatReadyReelPlanError("full", "ru")).not.toContain("—");
  });
});

describe("OKI ready reel media plan action and suggestions", () => {
  it("offers media plan placement and suggestions when a reel finishes in OkiPodlozhkaFlow", async () => {
    let finish!: (v: WorkshopPlayback) => void;
    const api = makeApi({
      playback: vi.fn(() => new Promise<WorkshopPlayback>((resolve) => { finish = resolve; })),
    });
    const onOpenWorkshop = vi.fn();
    const onOpenMediaPlan = vi.fn();
    const onSuggestPrompt = vi.fn();

    render(
      <OkiPodlozhkaFlow
        video={{ name: "car.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }}
        request="ролик про привычки"
        api={api as unknown as PodlozhkaApi}
        onOpenWorkshop={onOpenWorkshop}
        onOpenMediaPlan={onOpenMediaPlan}
        onSuggestPrompt={onSuggestPrompt}
      />,
    );

    const buildBtn = (await screen.findByTestId("oki-scenario-create-video")) as HTMLButtonElement;
    await waitFor(() => expect(buildBtn.disabled).toBe(false));
    fireEvent.click(buildBtn);
    await waitFor(() => expect(api.playback).toHaveBeenCalled());

    await act(async () =>
      finish({
        state: "ready",
        url: "https://media.example.test/rendered.mp4",
        outputId: "22222222-2222-4222-8222-222222222222",
        scheduledFor: null,
      }),
    );

    expect(await screen.findByTestId("oki-podlozhka-mediaplan-offer")).toBeTruthy();
    expect(screen.getByTestId("oki-podlozhka-add-mediaplan").textContent).toContain("Разместить в медиаплане");
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
    expect(screen.getByTestId("oki-podlozhka-suggestion-caption")).toBeTruthy();
    expect(screen.getByTestId("oki-podlozhka-suggestion-alt-hooks")).toBeTruthy();
    expect(screen.getByTestId("oki-podlozhka-suggestion-next-reel")).toBeTruthy();
    expect(screen.getByTestId("oki-podlozhka-suggestion-open-mediaplan")).toBeTruthy();

    fireEvent.click(screen.getByTestId("oki-podlozhka-suggestion-caption"));
    expect(onSuggestPrompt).toHaveBeenCalledTimes(1);
    expect(onSuggestPrompt.mock.calls[0]![0]).toContain("Напиши описание и призыв к действию");

    fireEvent.click(screen.getByTestId("oki-podlozhka-add-mediaplan"));
    await waitFor(() => expect(api.planToMediaPlan).toHaveBeenCalledWith("22222222-2222-4222-8222-222222222222"));

    const status = await screen.findByTestId("oki-podlozhka-mediaplan-status");
    expect(status.textContent).toContain("Ролик в медиаплане");
    expect(status.textContent).toContain("10:00");
    expect(status.textContent).toContain("МСК");

    expect(screen.getByTestId("oki-podlozhka-suggestion-week-plan")).toBeTruthy();
    expect(screen.queryByTestId("oki-podlozhka-suggestion-open-mediaplan")).toBeNull();

    fireEvent.click(screen.getByTestId("oki-podlozhka-open-mediaplan"));
    expect(onOpenMediaPlan).toHaveBeenCalledWith("2026-12-20");
  });

  it("shows a friendly error when all media plan slots are full", async () => {
    const api = makeApi({
      playback: vi.fn(async (): Promise<WorkshopPlayback> => ({
        state: "ready",
        url: "https://media.example.test/rendered.mp4",
        outputId: "33333333-3333-4333-8333-333333333333",
        scheduledFor: null,
      })),
      planToMediaPlan: vi.fn(async () => ({ ok: false as const, error: "full" })),
    });

    render(
      <OkiRestoredPodlozhka
        draftId="11111111-1111-4111-8111-111111111111"
        api={api as unknown as PodlozhkaApi}
        onOpenWorkshop={vi.fn()}
        onOpenMediaPlan={vi.fn()}
        onSuggestPrompt={vi.fn()}
      />,
    );

    const addBtn = await screen.findByTestId("oki-podlozhka-add-mediaplan");
    fireEvent.click(addBtn);

    const err = await screen.findByTestId("oki-podlozhka-mediaplan-error");
    expect(err.textContent).toContain("нет свободных слотов");
  });

  it("renders already-scheduled state on restored ready reel", async () => {
    const onOpenMediaPlan = vi.fn();
    const api = makeApi({
      playback: vi.fn(async (): Promise<WorkshopPlayback> => ({
        state: "ready",
        url: "https://media.example.test/rendered.mp4",
        outputId: "44444444-4444-4444-8444-444444444444",
        scheduledFor: "2026-12-21T15:00:00.000Z",
      })),
    });

    render(
      <OkiRestoredPodlozhka
        draftId="11111111-1111-4111-8111-111111111111"
        topic="как начать бегать"
        api={api as unknown as PodlozhkaApi}
        onOpenWorkshop={vi.fn()}
        onOpenMediaPlan={onOpenMediaPlan}
        onSuggestPrompt={vi.fn()}
      />,
    );

    const status = await screen.findByTestId("oki-podlozhka-mediaplan-status");
    expect(status.textContent).toContain("18:00");
    expect(screen.queryByTestId("oki-podlozhka-add-mediaplan")).toBeNull();
    fireEvent.click(screen.getByTestId("oki-podlozhka-open-mediaplan"));
    expect(onOpenMediaPlan).toHaveBeenCalledWith("2026-12-21");
  });

  it("passes hookText from restored playback into caption suggestion prompt when topic is empty", async () => {
    const onSuggestPrompt = vi.fn();
    const api = makeApi({
      playback: vi.fn(async (): Promise<WorkshopPlayback> => ({
        state: "ready",
        url: "https://media.example.test/rendered.mp4",
        outputId: "55555555-5555-4555-8555-555555555555",
        scheduledFor: null,
        hookText: "Три ошибки, из-за которых Reels не досматривают",
      })),
    });

    render(
      <OkiRestoredPodlozhka
        draftId="11111111-1111-4111-8111-111111111111"
        topic=""
        api={api as unknown as PodlozhkaApi}
        onOpenWorkshop={vi.fn()}
        onOpenMediaPlan={vi.fn()}
        onSuggestPrompt={onSuggestPrompt}
      />,
    );

    const captionBtn = await screen.findByTestId("oki-podlozhka-suggestion-caption");
    fireEvent.click(captionBtn);
    expect(onSuggestPrompt).toHaveBeenCalledWith(
      "Напиши описание и призыв к действию для готового ролика с хуком: «Три ошибки, из-за которых Reels не досматривают»",
    );
  });
});
