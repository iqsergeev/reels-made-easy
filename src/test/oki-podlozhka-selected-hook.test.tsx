import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { LangProvider } from "@/lib/i18n";
import { reviewedWorkshopScenario } from "@/lib/workshop-scenario-review";

afterEach(cleanup);

const STUB = "Планы на этот день были одни";

function makeDraft(style: "simple" | "scenario") {
  return {
    id: "11111111-1111-4111-8111-111111111111", path: "u1/oki-chat/clip.mp4", name: "clip.mp4", size: 1024,
    contentType: "video/mp4", hookText: "x", caption: "", codeWord: "", codeWordReward: "", reward: "",
    status: "draft" as const, failed: false, autofillPending: false, batchId: null, lastError: null, builtAt: null,
    createdAt: "2026-12-22T08:00:00Z", updatedAt: "2026-12-22T08:00:00Z", autofillDone: false, style,
  };
}

describe("OKI подложка: выбранный сценарный хук уходит в сборку", () => {
  it("sends the exact edited on-screen text to setMode/build, never the stub", async () => {
    const api: PodlozhkaApi = {
      start: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setMode: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      playback: vi.fn(async () => ({ state: "processing" as const })),
      resolveUrl: vi.fn(async () => "https://example.com/clip.mp4"),
    } as unknown as PodlozhkaApi;
    render(
      <LangProvider>
        <OkiPodlozhkaFlow video={{ name: "IMG_4065.MOV", url: "storage://chat-attachments/u1/clip.mp4" }}
          request="сценарный ролик про бизнес" api={api} />
      </LangProvider>,
    );
    const onScreen = (await screen.findByTestId("oki-scenario-onscreen")) as HTMLTextAreaElement;
    const mine = "Мой собственный хук про бизнес.\n\nВторой абзац, который я сам поправил.\n\nА ты как думаешь?";
    fireEvent.change(onScreen, { target: { value: mine } });
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    await waitFor(() => expect(api.build).toHaveBeenCalled());
    const modeCalls = (api.setMode as ReturnType<typeof vi.fn>).mock.calls;
    const last = modeCalls[modeCalls.length - 1]![0];
    expect(last.style).toBe("scenario");
    expect(last.hookText).toBe(mine.trim());
    const b = (api.build as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(b.approvedScenario?.hookText).toBe(mine.trim());
    expect(JSON.stringify([last, b])).not.toContain(STUB);
  });

  it("normalizes single-paragraph scenario text so approvedScenario passes server validation", async () => {
    const api: PodlozhkaApi = {
      start: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setMode: vi.fn(async ({ style }) => ({ ok: true as const, draft: makeDraft(style) })),
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      playback: vi.fn(async () => ({ state: "processing" as const })),
      resolveUrl: vi.fn(async () => "https://example.com/clip.mp4"),
    } as unknown as PodlozhkaApi;
    render(
      <LangProvider>
        <OkiPodlozhkaFlow video={{ name: "IMG_4065.MOV", url: "storage://chat-attachments/u1/clip.mp4" }}
          request="сценарный ролик про бизнес" api={api} />
      </LangProvider>,
    );
    const onScreen = (await screen.findByTestId("oki-scenario-onscreen")) as HTMLTextAreaElement;
    const singleParagraph =
      "После 4 лет работы он при всём отделе закрыл мой проект на 2 миллиона и убрал моё имя из списка. " +
      "Я спросил: «Ты серьёзно меня просто вычеркнул?!» Он молча сложил папку и вышел из зала. " +
      "А на следующий день утром мне прислали его черновик договора...";
    fireEvent.change(onScreen, { target: { value: singleParagraph } });
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    await waitFor(() => expect(api.build).toHaveBeenCalled());
    const b = (api.build as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(reviewedWorkshopScenario.safeParse(b.approvedScenario).success).toBe(true);
    expect(b.approvedScenario?.hookText).toContain("вычеркнул?!»\n\nОн молча");
    expect(reviewedWorkshopScenario.safeParse({ hookText: singleParagraph, caption: "Описание к ролику." }).success).toBe(true);
  });
});
