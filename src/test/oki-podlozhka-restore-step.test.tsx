import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi, type PodlozhkaFlowSnapshot } from "@/components/cabinet/OkiPodlozhkaFlow";
import { parseHelpTurns, readPodlozhkaState } from "@/lib/chat-help-turns";
import { podlozhkaChatTitle } from "@/lib/podlozhka-project";
import type { WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import { draftFromRow } from "@/lib/workshop-drafts";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const row = (style: string, hook: string) =>
  draftFromRow({
    id: "11111111-1111-4111-8111-111111111111",
    object_path: "u1/oki-chat/a.mp4",
    file_name: "a.mp4",
    file_size: 1,
    content_type: "video/mp4",
    hook_text: hook,
    caption: "",
    code_word: "",
    code_word_reward: "",
    status: "draft",
    batch_id: null,
    last_error: null,
    built_at: null,
    created_at: "2026-12-10T10:00:00Z",
    reel_style: style,
  });

type Mocked = { [K in Exclude<keyof PodlozhkaApi, "generateSourceCopy" | "saveDraft">]-?: ReturnType<typeof vi.fn> };
function mockApi(): Mocked {
  return {
    start: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setMode: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setHook: vi.fn(async () => ({ ok: true })),
    setCaption: vi.fn(),
    generateCaption: vi.fn(async () => ({ ok: true, caption: "Авто описание - сохрани себе." })),
    approveOutput: vi.fn(async () => ({ ok: true })),
    generateHooks: vi.fn(async () => ({ ok: false })),
    build: vi.fn(async () => ({ ok: true })),
    resolveUrl: vi.fn(async () => null),
    saveTurn: vi.fn(async () => ({ ok: true })),
    playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    planToMediaPlan: vi.fn(async () => ({ ok: true as const, scheduledFor: "2026-12-20T07:00:00.000Z" })),
    generateScenarioPackage: vi.fn(async () => ({ ok: false })),
    getUpsellStatus: vi.fn(async () => ({ ok: false })),
    toggleAutopilot: vi.fn(async () => ({ ok: true })),
  };
}

afterEach(cleanup);

describe("чат «Видео с подложкой»: возврат на тот же шаг", () => {
  it("снимок шага сохраняется и поток встаёт на готовый ролик без повторной заготовки", async () => {
    const api = mockApi();
    const snaps: PodlozhkaFlowSnapshot[] = [];
    const video = { name: "a.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" };
    const first = render(
      <OkiPodlozhkaFlow video={video} request="сценарный ролик про юбилей" api={api as unknown as PodlozhkaApi} onSnapshot={(s) => snaps.push(s)} />,
    );
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(Object.keys(snaps.at(-1)!.drafts)).toContain(video.url));
    first.unmount();
    const saved = JSON.parse(JSON.stringify(snaps.at(-1)!)) as PodlozhkaFlowSnapshot;
    saved.stage = "ready";
    saved.ready = { [video.url]: { url: "https://media.example.test/done.mp4", scheduledFor: null, caption: "Описание ролика" } };
    saved.scenarios = { [video.url]: { hook: "Юбилей", onScreen: "Контракт на 900 тысяч", caption: "Описание ролика", seed: 1, edited: true } };
    const api2 = mockApi();
    render(<OkiPodlozhkaFlow video={video} request="сценарный ролик про юбилей" api={api2 as unknown as PodlozhkaApi} initialSnapshot={saved} />);
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-done")).toBeTruthy());
    expect(api2.start).not.toHaveBeenCalled();
    expect(api2.generateScenarioPackage).not.toHaveBeenCalled();
  });

  it("сохранённый снимок переживает разбор истории, общий заголовок уточняется темой", () => {
    const state = JSON.stringify({ kind: "funnel", step: "generate", selectedIds: ["o1"], topic: "юбилей" });
    const [t] = parseHelpTurns([{ id: "overlay-funnel-1", at: 1, user: "Видео с подложкой", podlozhkaState: state }]);
    expect(readPodlozhkaState(t!.podlozhkaState)).toMatchObject({ kind: "funnel", step: "generate" });
    expect(parseHelpTurns([{ id: "x", at: 1, user: "u", podlozhkaState: "{\"kind\":\"bad\"}" }])[0]!.podlozhkaState).toBeUndefined();
    expect(podlozhkaChatTitle("юбилей компании")).toBe("Видео с подложкой · юбилей компании");
  });
});
