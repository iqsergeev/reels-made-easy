import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildAssSubtitles,
  escapeAssText,
  findActiveSubtitleCue,
  formatAssTime,
  formatTimecode,
  groupWordsIntoChunks,
  redistributeSegmentWords,
  SUBTITLE_STYLES,
  type SubtitleSegment,
} from "@/lib/video-subtitles";

const stitchMock = vi.fn();
const renderMock = vi.fn();

vi.mock("@/lib/video-stitch.functions", () => ({
  stitchAndTranscribeFn: (...args: unknown[]) => stitchMock(...args),
  renderSubtitledVideoFn: (...args: unknown[]) => renderMock(...args),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

import { VideoStitchSubtitlesModal } from "@/components/cabinet/VideoStitchSubtitlesModal";
import type { GeneratedItem } from "@/lib/content.functions";

afterEach(() => {
  cleanup();
  stitchMock.mockReset();
  renderMock.mockReset();
});

describe("video-subtitles ASS generator", () => {
  it("formats ASS timestamps and UI timecodes accurately", () => {
    expect(formatAssTime(0)).toBe("0:00:00.00");
    expect(formatAssTime(65.432)).toBe("0:01:05.43");
    expect(formatAssTime(-5)).toBe("0:00:00.00");
    expect(formatTimecode(0)).toBe("00:00");
    expect(formatTimecode(125.9)).toBe("02:05");
  });

  it("escapes ASS special characters and newlines", () => {
    expect(escapeAssText("Текст {с} \\ слэшем\nновая")).toBe("Текст \\{с\\} \\\\ слэшем\\Nновая");
  });

  it("keeps original word timestamps when text is unchanged and redistributes when edited", () => {
    const seg: SubtitleSegment = {
      id: "seg-1",
      startSec: 1,
      endSec: 4,
      text: "Привет новый мир",
      words: [
        { startSec: 1.0, endSec: 1.6, word: "Привет" },
        { startSec: 1.6, endSec: 2.5, word: "новый" },
        { startSec: 2.5, endSec: 4.0, word: "мир" },
      ],
    };

    const unchanged = redistributeSegmentWords(seg);
    expect(unchanged[0]?.endSec).toBe(1.6);
    expect(unchanged[2]?.startSec).toBe(2.5);

    const edited = redistributeSegmentWords({
      ...seg,
      text: "Привет чудесный большой мир",
    });
    expect(edited).toHaveLength(4);
    expect(edited[0]!.startSec).toBe(1);
    expect(edited[edited.length - 1]!.endSec).toBe(4);
    for (let i = 1; i < edited.length; i++) {
      expect(edited[i]!.startSec).toBeGreaterThanOrEqual(edited[i - 1]!.startSec);
      expect(edited[i]!.endSec).toBeGreaterThan(edited[i]!.startSec);
    }
  });

  it("groups words into readable chunks and builds valid ASS with word highlighting", () => {
    const segs: SubtitleSegment[] = [
      {
        id: "seg-1",
        startSec: 0,
        endSec: 3.2,
        text: "Один два три четыре пять шесть",
      },
    ];
    const words = redistributeSegmentWords(segs[0]!);
    const chunks = groupWordsIntoChunks(words, 4, 28);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    for (const style of SUBTITLE_STYLES) {
      const ass = buildAssSubtitles(segs, style.id, { playResX: 1080, playResY: 1920 });
      expect(ass).toContain("[Script Info]");
      expect(ass).toContain("PlayResX: 1080");
      expect(ass).toContain("PlayResY: 1920");
      expect(ass).toContain("DejaVu Sans");
      expect(ass).toContain("Dialogue: 0,");
      expect(ass).toContain("{\\c&H00FFFFFF&");
      if (style.id === "bold") {
        expect(ass).toContain("ОДИН");
      }
    }
  });
});

describe("findActiveSubtitleCue", () => {
  const segs: SubtitleSegment[] = [{ id: "s1", startSec: 1, endSec: 3, text: "Раз два три" }];
  it("returns static first phrase before first segment", () => {
    const cue = findActiveSubtitleCue(segs, 0);
    expect(cue?.isStaticPreview).toBe(true);
    expect(cue?.words.map((w) => w.word)).toEqual(["Раз", "два", "три"]);
  });
  it("tracks active word and reacts to edited text like the ASS generator", () => {
    expect(findActiveSubtitleCue(segs, 1.05)?.activeWordIndex).toBe(0);
    expect(findActiveSubtitleCue(segs, 2.9)?.activeWordIndex).toBe(2);
    const edited = findActiveSubtitleCue([{ ...segs[0]!, text: "Раз два" }], 2.9);
    expect(edited?.words).toHaveLength(2);
    expect(edited?.activeWordIndex).toBe(1);
    expect(findActiveSubtitleCue(segs, 5)).toBeNull();
  });
  it("adapts ASS safe zone and chunking for horizontal 16:9 videos", () => {
    const longSeg: SubtitleSegment[] = [
      { id: "s1", startSec: 0, endSec: 4, text: "Один два три четыре пять шесть семь" },
    ];
    const landscapeAss = buildAssSubtitles(longSeg, "classic", { playResX: 1920, playResY: 1080 });
    const portraitAss = buildAssSubtitles(longSeg, "classic", { playResX: 1080, playResY: 1920 });
    expect(landscapeAss).toContain("PlayResX: 1920");
    expect(landscapeAss).toContain("PlayResY: 1080");
    expect(landscapeAss).toContain(",76,1");
    expect(portraitAss).toContain(",270,1");

    const cueLandscape = findActiveSubtitleCue(longSeg, 0.2, "classic", { isLandscape: true });
    const cuePortrait = findActiveSubtitleCue(longSeg, 0.2, "classic", { isLandscape: false });
    expect(cueLandscape?.words.length).toBeGreaterThan(cuePortrait?.words.length ?? 0);
  });
});

describe("VideoStitchSubtitlesModal UI", () => {
  const sampleVideos: GeneratedItem[] = [
    {
      id: "vid-1",
      kind: "video",
      model: "kling-3",
      prompt: "Первый ролик",
      params: {},
      status: "ready",
      url: "https://example.com/1.mp4",
      posterUrl: null,
      live: true,
      aspect: "9:16",
      hidden: false,
      createdAt: "2026-12-22T10:00:00.000Z",
    },
    {
      id: "vid-2",
      kind: "video",
      model: "kling-3",
      prompt: "Второй ролик",
      params: {},
      status: "ready",
      url: "https://example.com/2.mp4",
      posterUrl: null,
      live: true,
      aspect: "9:16",
      hidden: false,
      createdAt: "2026-12-22T10:05:00.000Z",
    },
  ];

  it("lets user pick videos, reorder them, edit recognized text, and render", async () => {
    stitchMock.mockResolvedValue({
      ok: true,
      draftId: "11111111-1111-4111-8111-111111111111",
      stitchedVideoUrl: "https://example.com/stitched.mp4",
      durationSec: 8.5,
      noSpeech: false,
      segments: [{ id: "seg-1", startSec: 0, endSec: 2.5, text: "Привт мир" }],
    });
    const renderedItem: GeneratedItem = {
      ...sampleVideos[0]!,
      id: "vid-final",
      prompt: "Склеенный ролик",
    };
    renderMock.mockResolvedValue({ ok: true, item: renderedItem });

    const onCreated = vi.fn();
    const onClose = vi.fn();

    render(
      React.createElement(VideoStitchSubtitlesModal, {
        open: true,
        videos: sampleVideos,
        onClose,
        onCreated,
      }),
    );

    fireEvent.click(screen.getByTestId("video-stitch-pick-vid-1"));
    fireEvent.click(screen.getByTestId("video-stitch-pick-vid-2"));

    expect(screen.getByTestId("video-stitch-order-item-0")).toHaveTextContent("Первый ролик");
    fireEvent.click(screen.getByTestId("video-stitch-up-1"));
    expect(screen.getByTestId("video-stitch-order-item-0")).toHaveTextContent("Второй ролик");

    fireEvent.click(screen.getByTestId("video-stitch-next"));

    await waitFor(() => {
      expect(screen.getByTestId("video-stitch-segment-0")).toBeInTheDocument();
    });
    expect(stitchMock).toHaveBeenCalledWith({ data: { contentIds: ["vid-2", "vid-1"] } });

    expect(screen.getByTestId("video-stitch-live-subtitles")).toHaveTextContent("Привт");
    expect(screen.getByTestId("video-stitch-style-preview-pill")).toHaveTextContent("ролик");
    fireEvent.change(screen.getByTestId("video-stitch-segment-0"), {
      target: { value: "Привет мир" },
    });
    expect(screen.getByTestId("video-stitch-live-subtitles")).toHaveTextContent("Привет");
    fireEvent.click(screen.getByTestId("video-stitch-style-bold"));
    expect(screen.getByTestId("video-stitch-live-subtitles")).toHaveAttribute("data-style", "bold");
    fireEvent.click(screen.getByTestId("video-stitch-render"));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(renderedItem);
    });
    expect(renderMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        draftId: "11111111-1111-4111-8111-111111111111",
        styleId: "bold",
        includeSubtitles: true,
        segments: [expect.objectContaining({ text: "Привет мир" })],
      }),
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("complies with xReels UI copy and strict monochrome rules", () => {
    const src = readFileSync(join(__dirname, "..", "components", "cabinet", "VideoStitchSubtitlesModal.tsx"), "utf8");
    const uiSrc = src.replace(/^import\s+.*$/gm, "");
    expect(src).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
    expect(src).not.toMatch(/emerald|green|purple|violet|yellow|amber|indigo|blue-/i);
    expect(uiSrc).not.toMatch(/FFmpeg|Whisper|ElevenLabs|Supabase/i);
    expect(src).not.toMatch(/тариф/i);
    expect(src).not.toContain("—");
  });
});
