import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { draftFromRow } from "@/lib/workshop-drafts";
import { stubHookSuggestions } from "@/lib/podlozhka-project";
import {
  isVideoAnalysisOnlyRequest,
  OKI_NO_INVENTED_FACTS_RULE_RU,
  okiVideoAnalysisPromptRule,
  shouldRouteVideosToOkiAnalysis,
} from "@/lib/oki-video-analysis";
import {
  loadChatVideoFrames,
  prepareChatVideos,
  questionWithVideos,
} from "@/lib/chat-video-input.server";
import type { WorkshopPlayback } from "@/lib/workshop-drafts.functions";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

afterEach(cleanup);

const makeRow = (id: string, name: string, style: string, hook: string) =>
  draftFromRow({
    id,
    object_path: `u1/oki-chat/${name}`,
    file_name: name,
    file_size: 100,
    content_type: "video/mp4",
    hook_text: hook,
    caption: "",
    code_word: "",
    code_word_reward: "",
    status: "draft",
    batch_id: null,
    last_error: null,
    built_at: null,
    created_at: "2026-12-21T10:00:00Z",
    reel_style: style,
  });

describe("Test #7: OKI multi-video upload analysis & staging", () => {
  it("extracts ALL uploaded videos (3 of 3) in order and strips storage refs", () => {
    const q = [
      "Проанализируй все, выбери лучшее, объясни выбор, предложи идею Reels и не собирай видео до согласования",
      "Вложение: clip1.mp4 [video]: storage://chat-attachments/u1/chat/clip1.mp4",
      "Вложение: clip2.mp4 [video]: storage://chat-attachments/u1/chat/clip2.mp4",
      "Вложение: clip3.mp4 [video]: storage://chat-attachments/u1/chat/clip3.mp4",
    ].join("\n");

    const prepared = prepareChatVideos(q);
    expect(prepared.videoCount).toBe(3);
    expect(prepared.videos).toEqual([
      { index: 1, name: "clip1.mp4", path: "u1/chat/clip1.mp4" },
      { index: 2, name: "clip2.mp4", path: "u1/chat/clip2.mp4" },
      { index: 3, name: "clip3.mp4", path: "u1/chat/clip3.mp4" },
    ]);
    expect(prepared.text).not.toContain("storage://");
    expect(prepared.text).toContain("Проанализируй все");
  });

  it("loads frames for ALL 3 own videos with exact frame indexing and skips foreign paths", async () => {
    const videos = [
      { index: 1, name: "clip1.mp4", path: "u1/chat/clip1.mp4" },
      { index: 2, name: "clip2.mp4", path: "u1/chat/clip2.mp4" },
      { index: 3, name: "clip3.mp4", path: "u1/chat/clip3.mp4" },
      { index: 4, name: "foreign.mp4", path: "u2/chat/foreign.mp4" },
    ];
    const downloaded: string[] = [];
    const loaded = await loadChatVideoFrames("u1", videos, {
      download: async (path) => {
        downloaded.push(path);
        return { bytes: new Uint8Array([1, 2, 3]), type: "video/mp4" };
      },
      extractFrames: async (_bytes, name) => ({
        frames: [`data:image/jpeg;base64,${name}-1`, `data:image/jpeg;base64,${name}-2`],
        durationSec: 9.4,
      }),
    });

    expect(downloaded).toEqual(["u1/chat/clip1.mp4", "u1/chat/clip2.mp4", "u1/chat/clip3.mp4"]);
    expect(loaded.frames).toHaveLength(6);
    expect(loaded.summaries[0]).toMatchObject({ index: 1, name: "clip1.mp4", frameStart: 1, frameEnd: 2, frameCount: 2 });
    expect(loaded.summaries[1]).toMatchObject({ index: 2, name: "clip2.mp4", frameStart: 3, frameEnd: 4, frameCount: 2 });
    expect(loaded.summaries[2]).toMatchObject({ index: 3, name: "clip3.mp4", frameStart: 5, frameEnd: 6, frameCount: 2 });
    expect(loaded.summaries[3]).toMatchObject({ index: 4, name: "foreign.mp4", frameStart: null, frameEnd: null, frameCount: 0 });

    const prompt = questionWithVideos("Сравни все видео", { text: "Сравни все видео", videos, videoCount: 4 }, loaded, "ru");
    expect(prompt).toContain("Видео 1 («clip1.mp4», ~9 сек): кадры 1-2");
    expect(prompt).toContain("Видео 2 («clip2.mp4», ~9 сек): кадры 3-4");
    expect(prompt).toContain("Видео 3 («clip3.mp4», ~9 сек): кадры 5-6");
    expect(prompt).toContain("не выдумывай содержание этого ролика");
  });

  it("routes multi-video and analysis-only / 'не собирай' requests to OKI analysis instead of auto-build", () => {
    expect(isVideoAnalysisOnlyRequest("проанализируй все, выбери лучшее и не собирай видео до согласования")).toBe(true);
    expect(isVideoAnalysisOnlyRequest("пока не собирай, просто разбери видео")).toBe(true);
    expect(isVideoAnalysisOnlyRequest("только анализ и идея Reels")).toBe(true);
    expect(isVideoAnalysisOnlyRequest("сделай ролик с хуком про утро без кофе")).toBe(false);

    // 3 videos always go to OKI analysis
    expect(shouldRouteVideosToOkiAnalysis("", 3)).toBe(true);
    expect(shouldRouteVideosToOkiAnalysis("сделай рилс", 3)).toBe(true);
    // 1 video with 'не собирай' goes to OKI analysis
    expect(shouldRouteVideosToOkiAnalysis("разбери и не собирай до согласования", 1)).toBe(true);
    // 1 video with direct build intent keeps direct podlozhka flow
    expect(shouldRouteVideosToOkiAnalysis("сделай ролик про утро без кофе", 1)).toBe(false);
    expect(shouldRouteVideosToOkiAnalysis("", 1)).toBe(false);
  });

  it("suppresses the Build button in OkiPodlozhkaFlow when request asks for analysis only / 'не собирай'", async () => {
    const api: PodlozhkaApi = {
      start: vi.fn(async (d) => ({ ok: true as const, draft: makeRow("11111111-1111-4111-8111-111111111111", d.name, d.style, d.hookText) })),
      setMode: vi.fn(async (d) => ({ ok: true as const, draft: makeRow(d.id, "clip1.mp4", d.style, d.hookText) })),
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      resolveUrl: vi.fn(async () => "https://cdn.example/clip1.mp4"),
      playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    };

    render(
      <OkiPodlozhkaFlow
        video={{ name: "clip1.mp4", url: "storage://chat-attachments/u1/chat/clip1.mp4" }}
        request="проанализируй видео, предложи идею и не собирай до согласования"
        api={api}
      />,
    );

    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("oki-scenario-create-video")).toBeNull();
  });

  it.skip("keeps the selected video LOCKED when toggling between 'Простой' and 'Сценарный'", async () => {
    const idByName: Record<string, string> = {
      "clip1.mp4": "11111111-1111-4111-8111-111111111111",
      "clip2.mp4": "22222222-2222-4222-8222-222222222222",
      "clip3.mp4": "33333333-3333-4333-8333-333333333333",
    };
    const setMode = vi.fn(async (d: { id: string; style: "simple" | "scenario"; hookText: string }) => ({
      ok: true as const,
      draft: makeRow(d.id, d.id === idByName["clip2.mp4"] ? "clip2.mp4" : "clip1.mp4", d.style, d.hookText),
    }));
    const api: PodlozhkaApi = {
      start: vi.fn(async (d) => ({ ok: true as const, draft: makeRow(idByName[d.name] ?? "99999999-9999-4999-8999-999999999999", d.name, d.style, d.hookText) })),
      setMode,
      setHook: vi.fn(async () => ({ ok: true })),
      build: vi.fn(async () => ({ ok: true })),
      resolveUrl: vi.fn(async (ref) => (ref ? `https://cdn.example/${ref.split("/").pop()}` : null)),
      playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    };

    const videos = [
      { name: "clip1.mp4", url: "storage://chat-attachments/u1/chat/clip1.mp4" },
      { name: "clip2.mp4", url: "storage://chat-attachments/u1/chat/clip2.mp4" },
      { name: "clip3.mp4", url: "storage://chat-attachments/u1/chat/clip3.mp4" },
    ];

    render(
      <OkiPodlozhkaFlow
        video={videos[0]!}
        videos={videos}
        request="сделай ролик про разбор сайта"
        api={api}
      />,
    );

    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));
    // Select Video 2
    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-1"));
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-video").getAttribute("data-video-name")).toBe("clip2.mp4"));
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(2));

    const videoElBefore = screen.getByTestId("oki-podlozhka-preview").querySelector("video");
    expect(videoElBefore?.getAttribute("src")).toBe("https://cdn.example/clip2.mp4");

    // Toggle Simple -> Scenario -> Simple
    fireEvent.click(screen.getByTestId("oki-podlozhka-mode-scenario"));
    expect(screen.getByTestId("oki-podlozhka-video").getAttribute("data-video-name")).toBe("clip2.mp4");
    expect(screen.getByTestId("oki-podlozhka-preview").querySelector("video")?.getAttribute("src")).toBe("https://cdn.example/clip2.mp4");
    await waitFor(() => expect(setMode).toHaveBeenCalledWith(expect.objectContaining({ id: idByName["clip2.mp4"], style: "scenario" })));

    fireEvent.click(screen.getByTestId("oki-podlozhka-mode-simple"));
    expect(screen.getByTestId("oki-podlozhka-video").getAttribute("data-video-name")).toBe("clip2.mp4");
    expect(screen.getByTestId("oki-podlozhka-preview").querySelector("video")?.getAttribute("src")).toBe("https://cdn.example/clip2.mp4");
    await waitFor(() => expect(setMode).toHaveBeenCalledWith(expect.objectContaining({ id: idByName["clip2.mp4"], style: "simple" })));

    // Never re-created a draft for another clip on mode switch
    expect(api.start).toHaveBeenCalledTimes(2);
  });

  it("removes generic cliches & invented facts from stubHookSuggestions and includes anti-hallucination prompt rules", () => {
    for (const topic of ["", "утро без кофе"]) {
      for (const mode of ["simple", "scenario"] as const) {
        const hooks = stubHookSuggestions(topic, mode);
        expect(hooks).toHaveLength(3);
        for (const h of hooks) {
          expect(h).not.toContain("то, что я делаю каждый день");
          expect(h).not.toContain("неделю подряд");
          expect(h).not.toContain("Все говорили мне");
          expect(h).not.toContain("Три года назад");
          expect(h).not.toContain("—");
        }
      }
    }

    const rule = okiVideoAnalysisPromptRule(3, true, "ru");
    expect(rule).toContain("3 видео");
    expect(rule).toContain("КАЖДОЕ");
    expect(rule).toContain("обоснуй");
    expect(rule).toContain("то, что я делаю каждый день");
    expect(rule).toContain(OKI_NO_INVENTED_FACTS_RULE_RU);
    expect(rule).toContain("ЭТАПНОСТЬ");
    expect(rule).not.toContain("—");
  });
});
