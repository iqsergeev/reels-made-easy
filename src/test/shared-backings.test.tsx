import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => ({}) }));
vi.mock("@/lib/reach-section.functions", () => ({
  getUserBackings: vi.fn(),
  saveReachBacking: vi.fn(),
  saveReachBackings: vi.fn(),
  deleteReachBacking: vi.fn(),
}));
vi.mock("@/lib/video-preview", () => ({
  VIDEO_PREVIEW_TIME: 0.001,
  videoPreviewSrc: (url: string) => url,
  captureVideoPoster: vi.fn().mockResolvedValue("data:image/jpeg;base64,xx"),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/resumable-upload", () => ({ createVideoUpload: vi.fn() }));

import { SharedBackingsView, lastUsedBackingPath } from "@/components/cabinet/SharedBackings";
import { GalleryHooksStep } from "@/components/cabinet/GalleryHooksStep";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

const a = { path: "u/1-a.mp4", name: "a.mp4", size: 100, contentType: "video/mp4", url: "https://x/a.mp4", lastUsedAt: null };
const b = { ...a, path: "u/2-b.mp4", name: "b.mp4", url: "https://x/b.mp4", lastUsedAt: "2026-11-09T00:00:00Z" };

function renderBlock(
  patch: Partial<Parameters<typeof SharedBackingsView>[0]> = {},
  opts: { expand?: boolean } = {},
) {
  const props = {
    backings: [b, a],
    selectedPaths: [b.path],
    canDelete: true,
    onToggle: vi.fn(),
    onUpload: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue({ ok: true }),
    ...patch,
  };
  const list = props.backings;
  const shouldExpand = opts.expand ?? (list.length > 0 && !props.loading);
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SharedBackingsView {...props} />
    </LangProvider>,
  );
  if (shouldExpand) {
    const show = screen.queryByRole("button", { name: ru.backings.show });
    if (show) fireEvent.click(show);
  }
  return props;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(new Blob(), { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("SharedBackingsView («Ваши подложки» над вкладками)", () => {
  it("shows covers without native controls, the «Последняя» mark and the selection", () => {
    renderBlock();
    expect(screen.getByRole("region", { name: ru.backings.title })).toBeInTheDocument();
    expect(screen.getAllByText(ru.backings.last)).toHaveLength(1);
    expect(screen.getByRole("button", { name: ru.backings.pick("b.mp4") })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: ru.backings.pick("a.mp4") })).toHaveAttribute("aria-pressed", "false");
    for (const v of document.querySelectorAll("video")) {
      expect(v.hasAttribute("controls")).toBe(false);
      expect(v.hasAttribute("playsinline")).toBe(true);
    }
    expect(screen.getByText(ru.backings.selectedCount(1))).toBeInTheDocument();
  });

  it("tap on a cover opens a preview player that works on iPhone and can pick it", async () => {
    const { onToggle } = renderBlock();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.open("a.mp4") }));
    const dialog = await screen.findByRole("dialog");
    const video = dialog.querySelector("video")!;
    expect(video.hasAttribute("controls")).toBe(true);
    expect(video.hasAttribute("playsinline")).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.autoplay).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: ru.backings.use }));
    expect(onToggle).toHaveBeenCalledWith("u/1-a.mp4");
  });

  it("deletes only after confirmation", async () => {
    const { onDelete } = renderBlock();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.deleteLabel("a.mp4") }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.deleteYes }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("u/1-a.mp4"));
  });

  it("shows the refusal reason when a подложка is in work", async () => {
    renderBlock({ onDelete: vi.fn().mockResolvedValue({ ok: false, error: "Эта подложка сейчас в работе." }) });
    fireEvent.click(screen.getByRole("button", { name: ru.backings.deleteLabel("a.mp4") }));
    fireEvent.click(screen.getByRole("button", { name: ru.backings.deleteYes }));
    expect(await screen.findByRole("alert")).toHaveTextContent("сейчас в работе");
  });

  it("hides delete until the library migration is applied", () => {
    renderBlock({ canDelete: false });
    expect(screen.queryByRole("button", { name: ru.backings.deleteLabel("a.mp4") })).toBeNull();
  });

  it("holds the подложка examples: open when empty, behind a button otherwise", () => {
    renderBlock({ backings: [], selectedPaths: [] });
    expect(screen.getByText(ru.backings.none)).toBeInTheDocument();
    expect(screen.getByText(ru.upload.examplesTitle)).toBeInTheDocument();
    cleanup();
    renderBlock();
    expect(screen.queryByText(ru.upload.examplesTitle)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.showExamples }));
    expect(screen.getByText(ru.upload.examplesTitle)).toBeInTheDocument();
  });

  it("uploads a new video and rejects non-video files", async () => {
    const { onUpload } = renderBlock();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "doc.pdf", { type: "application/pdf" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.backings.videoOnly);
    fireEvent.change(input, { target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalled());
  });

  it("picks the most recently used one as «Последняя»", () => {
    expect(lastUsedBackingPath([a, b])).toBe(b.path);
    expect(lastUsedBackingPath([a])).toBeUndefined();
  });

  it("collapses to one line when there is at least one подложка", () => {
    renderBlock({}, { expand: false });
    expect(screen.getByText(ru.backings.countLine(2))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.backings.show })).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.hint)).toBeNull();
    expect(screen.queryByText(ru.upload.examplesTitle)).toBeNull();
    expect(screen.getByRole("button", { name: ru.backings.open("b.mp4") })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: ru.backings.title }).className).toMatch(/min-w-0/);
  });

  it("expands on «Показать» and collapses on «Скрыть»", () => {
    renderBlock({}, { expand: false });
    fireEvent.click(screen.getByRole("button", { name: ru.backings.show }));
    expect(screen.getByText(ru.backings.hint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.hide }));
    expect(screen.queryByText(ru.backings.hint)).toBeNull();
    expect(screen.getByText(ru.backings.countLine(2))).toBeInTheDocument();
  });

  it("does not flash the full block while the list is loading", () => {
    renderBlock({ backings: [], selectedPaths: [], loading: true }, { expand: false });
    expect(screen.getByRole("region", { name: ru.backings.title })).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.hint)).toBeNull();
    expect(screen.queryByText(ru.backings.none)).toBeNull();
    expect(screen.queryByText(ru.upload.examplesTitle)).toBeNull();
    expect(screen.queryByRole("button", { name: ru.backings.show })).toBeNull();
  });

  it("accepts several videos at once and shows a local preview with progress", async () => {
    const onUpload = vi.fn((_file: File, onProgress: (n: number) => void) => {
      onProgress(12);
      return new Promise(() => undefined);
    });
    renderBlock({ onUpload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    fireEvent.change(input, {
      target: {
        files: [
          new File(["a"], "one.mp4", { type: "video/mp4" }),
          new File(["b"], "two.mp4", { type: "video/mp4" }),
          new File(["c"], "skip.pdf", { type: "application/pdf" }),
        ],
      },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.backings.someSkipped(1));
    expect(screen.getAllByText(ru.backings.uploading(12))).toHaveLength(2);
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  });

  it("uploads several videos dropped onto the block", async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    renderBlock({ onUpload }, { expand: false });
    fireEvent.drop(screen.getByRole("region", { name: ru.backings.title }), {
      dataTransfer: {
        types: ["Files"],
        files: [
          new File(["a"], "one.mp4", { type: "video/mp4" }),
          new File(["b"], "two.MOV", { type: "" }),
        ],
      },
    });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
    expect(screen.getByText(ru.backings.hint)).toBeInTheDocument();
  });

  it("copy uses a short dash only, no «партия»", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") strings.push(String((v as (...x: unknown[]) => string)(2, "x")));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    [ru.backings, en.backings, ru.gallery, en.gallery].forEach(walk);
    for (const s of strings) expect(s).not.toMatch(/[\u2013\u2014]|парти/i);
  });
});

describe("GalleryHooksStep («Ролики из галереи»)", () => {
  function renderStep(selected = [b, a], demoRemaining?: number) {
    const onApply = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GalleryHooksStep nicheLabel="Эксперт" hasNiche selected={selected} demoRemaining={demoRemaining} onOpenNiche={vi.fn()} onApply={onApply} />
      </LangProvider>,
    );
    return onApply;
  }

  it("has only the niche hint and «Наложить хуки», no upload zone", () => {
    renderStep();
    expect(screen.getByText(new RegExp(ru.gallery.nicheHint("Эксперт")))).toBeInTheDocument();
    expect(screen.queryByText(ru.upload.pickFiles)).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    const button = screen.getByRole("button", { name: ru.gallery.apply });
    expect(button.parentElement!.className).toMatch(/sticky/);
  });

  it("applies hooks to the подложки picked in the shared block", () => {
    const onApply = renderStep();
    fireEvent.click(screen.getByRole("button", { name: ru.gallery.apply }));
    expect(onApply).toHaveBeenCalledWith([
      { path: b.path, name: "b.mp4", size: 100, contentType: "video/mp4", previewUrl: b.url },
      { path: a.path, name: "a.mp4", size: 100, contentType: "video/mp4", previewUrl: a.url },
    ]);
  });

  it("is disabled until a подложка is picked and respects the demo limit", () => {
    renderStep([]);
    expect(screen.getByRole("button", { name: ru.gallery.apply })).toBeDisabled();
    expect(screen.getByText(ru.gallery.needPick)).toBeInTheDocument();
    cleanup();
    const onApply = renderStep([b, a], 1);
    expect(screen.getByText(new RegExp(ru.gallery.overLimit(1)))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.gallery.apply }));
    expect(onApply.mock.calls[0]![0]).toHaveLength(1);
  });
});
