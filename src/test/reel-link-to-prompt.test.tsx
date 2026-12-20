import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/reel-link-prompt.functions", () => ({
  analyzeReelLinkFn: vi.fn(),
  getReelLinkCapabilitiesFn: vi.fn(async () => ({ ok: true, heygenConnected: false, live: true })),
}));
vi.mock("@/lib/content.functions", () => ({
  createGeneration: vi.fn(async () => ({
    ok: true,
    item: {
      id: "gen-1",
      kind: "video",
      model: "seedance-2-pro",
      prompt: "test",
      params: {},
      status: "processing",
      url: null,
      live: true,
      aspect: "9:16",
      hidden: false,
      createdAt: "2026-12-19T08:00:00Z",
    },
    items: [],
    stub: false,
  })),
}));
vi.mock("@/lib/chat-attachments", () => ({
  uploadChatAttachment: vi.fn(async () => ({ path: "uploads/face.jpg" })),
  storageRef: (p: string) => "storage://" + p,
}));

import { VIDEO_VISION_ANALYSIS_MODEL } from "@/lib/ai-models";
import {
  buildStartFramePrompt,
  parseInstagramReelUrl,
  type ReelPromptResult,
} from "@/lib/reel-link-prompt";
import { __setReelLinkTestDeps, analyzeReelLink, instagramShortcodeToMediaId } from "@/lib/reel-link-prompt.server";
import { ReelLinkToPrompt } from "@/components/cabinet/ReelLinkToPrompt";

const MOCK_RESULT: ReelPromptResult = {
  prompt:
    "Vertical 9:16 cinematic night street shot, smooth handheld dolly-in, moody tungsten backlight, subject walking toward camera with confident expression, crisp skin detail, 24fps film grain.",
  adaptedScript: "Если твои ролики застревают на 200 просмотрах - проверь первые две секунды кадра.",
  targetModel: "seedance-2-pro",
  recommendedMode: "cinematic",
  transcript: "Если ролики не залетают, смотри на первый кадр.",
  visionModel: VIDEO_VISION_ANALYSIS_MODEL,
  promptModel: "grok-4.20-0309-non-reasoning",
  source: "embed",
  analysis: {
    scenes: [
      {
        index: 1,
        startSec: 0,
        endSec: 2.4,
        shotType: "Крупный план",
        cameraMotion: "Плавный наезд",
        lighting: "Контровой тёплый свет",
        colorPalette: "Глубокий графит и мягкий янтарь",
        action: "Герой смотрит в камеру и делает шаг вперёд",
      },
      {
        index: 2,
        startSec: 2.4,
        endSec: 6,
        shotType: "Средний план",
        cameraMotion: "Динамичное сопровождение",
        lighting: "Неоновые отблески улицы",
        colorPalette: "Тёмный монохром с контрастными тенями",
        action: "Быстрая смена ракурса на движение по ночной улице",
      },
    ],
    visualStyle: "Киношный вертикальный кадр 9:16 с мягкой глубиной резкости",
    cameraMotion: "Плавный наезд с ручной стабилизацией",
    pacing: "Динамичная склейка каждые 2 секунды",
    hook: "Резкий визуальный контакт в первую секунду",
    storyArc: "Хук в движении - раскрытие мысли - сильный финальный кадр",
    recommendedMode: "cinematic",
    hasFace: true,
    durationSec: 12,
    caption: "Пример рилса",
  },
};

afterEach(() => {
  cleanup();
  __setReelLinkTestDeps(null);
});

describe("parseInstagramReelUrl", () => {
  it("accepts reel, reels and post URLs and rejects invalid input", () => {
    const ok = parseInstagramReelUrl("https://www.instagram.com/reel/DKx9demo123/?utm_source=ig");
    expect(ok).toEqual({
      ok: true,
      code: "DKx9demo123",
      kind: "reel",
      canonicalUrl: "https://www.instagram.com/reel/DKx9demo123/",
    });
    expect(parseInstagramReelUrl("")).toEqual({ ok: false, error: "empty" });
    expect(parseInstagramReelUrl("https://youtube.com/shorts/abc123")).toEqual({
      ok: false,
      error: "invalid_url",
    });
  });

  it("считает числовой id ролика из короткого кода", () => {
    expect(instagramShortcodeToMediaId("DYP800dgRj5")).toBe("3895599715231799545");
    expect(instagramShortcodeToMediaId("DhJAsjBRsY")).toBe("63371500010674968");
  });
});

describe("analyzeReelLink server pipeline", () => {
  it("calls OpenAI gpt-6.3-astra for vision analysis and grok-4.20 for prompt generation", async () => {
    let visionModelCalled = "";
    let visionImagesCount = 0;
    let promptInputSeen = "";

    __setReelLinkTestDeps({
      extractMedia: async () => ({
        ok: true,
        media: {
          frames: ["data:image/jpeg;base64,AAA", "data:image/jpeg;base64,BBB"],
          timestamps: [0.5, 3.0],
          cutTimestamps: [2.5],
          durationSec: 12,
          caption: "Test caption",
          hasFace: true,
          audioBuffer: Buffer.from("fake-mp3"),
          source: "embed",
        },
      }),
      transcribeAudio: async () => "Привет, проверь первый кадр",
      loadAuthorSummary: async () => "Ниша: экспертный контент про нейросети",
      visionCall: async (p) => {
        visionModelCalled = p.model;
        visionImagesCount = p.images.length;
        return JSON.stringify({
          scenes: MOCK_RESULT.analysis.scenes,
          visualStyle: MOCK_RESULT.analysis.visualStyle,
          cameraMotion: MOCK_RESULT.analysis.cameraMotion,
          pacing: MOCK_RESULT.analysis.pacing,
          hook: MOCK_RESULT.analysis.hook,
          storyArc: MOCK_RESULT.analysis.storyArc,
          recommendedMode: "cinematic",
          hasFace: true,
        });
      },
      promptCall: async (p) => {
        promptInputSeen = p.input;
        return JSON.stringify({
          prompt: MOCK_RESULT.prompt,
          adaptedScript: MOCK_RESULT.adaptedScript,
        });
      },
    });

    const outcome = await analyzeReelLink({
      userId: "user-1",
      url: "https://www.instagram.com/reel/DKx9demo123/",
      targetModel: "happywan",
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(visionModelCalled).toBe("gpt-6.3-astra");
    expect(visionModelCalled).toBe(VIDEO_VISION_ANALYSIS_MODEL);
    expect(visionImagesCount).toBe(2);
    expect(promptInputSeen).toContain("happywan");
    expect(promptInputSeen).toContain("Ниша: экспертный контент про нейросети");
    expect(outcome.result.visionModel).toBe("gpt-6.3-astra");
    expect(outcome.result.promptModel).toContain("grok");
    expect(outcome.result.targetModel).toBe("happywan");
  });

  it("builds a start-frame prompt referencing the user's face", () => {
    const p = buildStartFramePrompt(MOCK_RESULT.prompt, MOCK_RESULT.analysis);
    expect(p).toContain("reference face photo");
    expect(p).toContain("9:16");
  });
});

describe("ReelLinkToPrompt UI", () => {
  it("renders analysis card, editable prompt, and switches between cinematic and talking_head modes", () => {
    const { container } = render(
      <ReelLinkToPrompt defaultOpen initialResult={MOCK_RESULT} initialHeygenConnected={false} />,
    );

    expect(screen.getByTestId("reel-link-to-prompt")).toBeTruthy();
    expect(screen.getByTestId("reel-link-stages")).toBeTruthy();
    expect(screen.getByTestId("reel-link-result")).toBeTruthy();
    expect(screen.getByTestId("reel-link-scenes").querySelectorAll("li").length).toBe(2);

    const textarea = screen.getByTestId("reel-link-prompt-textarea") as HTMLTextAreaElement;
    expect(textarea.value).toContain("Vertical 9:16 cinematic");
    fireEvent.change(textarea, { target: { value: "Edited custom prompt" } });
    expect(textarea.value).toBe("Edited custom prompt");

    // Default mode is cinematic
    expect(screen.getByTestId("reel-panel-cinematic")).toBeTruthy();
    expect(screen.queryByTestId("reel-panel-talking-head")).toBeNull();

    // Switch to talking head
    fireEvent.click(screen.getByTestId("reel-mode-talking-head"));
    expect(screen.getByTestId("reel-panel-talking-head")).toBeTruthy();
    expect(screen.queryByTestId("reel-panel-cinematic")).toBeNull();

    // Switch talking head provider to HeyGen -> shows connect hint in Modules
    fireEvent.click(screen.getByTestId("reel-talking-provider-heygen"));
    expect(screen.getByTestId("reel-heygen-connect-hint")).toBeTruthy();

    // Copy & hygiene checks: no em-dash and no forbidden third-party names
    const visibleText = container.textContent ?? "";
    expect(visibleText).not.toContain("—");
    expect(visibleText).not.toMatch(/OpenAI|GPT|Grok|Kie\.ai|Zernio|yt-dlp|ffmpeg/i);
  });
});
