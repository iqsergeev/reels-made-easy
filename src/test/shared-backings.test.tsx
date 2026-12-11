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
  probeVideoMetadata: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/resumable-upload", () => ({ createVideoUpload: vi.fn() }));

import { SharedBackingsView, lastUsedBackingPath, summaryBacking } from "@/components/cabinet/SharedBackings";
import { GalleryHooksStep } from "@/components/cabinet/GalleryHooksStep";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

/** Похожее на настоящее видео: заголовок ftyp и размер больше порога битого файла. */
function vid(name: string, type = "video/mp4") {
  const head = new Uint8Array(2048);
  head.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  return new File([head], name, { type });
}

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

describe("SharedBackingsView («Подложки для видео» над вкладками)", () => {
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
    fireEvent.change(input, { target: { files: [vid("clip.mp4", "video/mp4")] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalled());
  });

  it("opens the file picker through a label, not click() on a hidden input", () => {
    renderBlock();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.id).toBeTruthy();
    expect(input.className).toMatch(/sr-only/);
    expect(input.style.display).not.toBe("none");
    const picker = screen.getByRole("button", { name: ru.backings.uploadNew });
    expect(picker.tagName).toBe("LABEL");
    expect(picker.getAttribute("for")).toBe(input.id);
    cleanup();
    renderBlock({}, { expand: false });
    const collapsedPicker = screen.getByRole("button", { name: ru.backings.uploadMore });
    expect(collapsedPicker.tagName).toBe("LABEL");
    expect(collapsedPicker.getAttribute("for")).toBe((document.querySelector('input[type="file"]') as HTMLInputElement).id);
  });

  it("keeps the picked files although Chrome empties the live FileList on value reset", async () => {
    const { onUpload } = renderBlock();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const live: File[] = [vid("clip.mp4")];
    Object.defineProperty(input, "files", { configurable: true, get: () => live });
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => "",
      set: () => {
        live.length = 0;
      },
    });
    fireEvent.change(input);
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
  });

  it("does not upload a broken video and says which file", async () => {
    const { onUpload } = renderBlock();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["hello!"], "fake.mp4", { type: "video/mp4" }), vid("good.mp4")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.backings.broken("fake.mp4"));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    expect(((onUpload as ReturnType<typeof vi.fn>).mock.calls[0]![0] as File).name).toBe("good.mp4");
  });

  it("stays open with «Повторить» when an upload fails, then retries", async () => {
    let calls = 0;
    const onUpload = vi.fn(() => (++calls === 1 ? Promise.reject(new Error("net")) : Promise.resolve(undefined)));
    renderBlock({ backings: [], selectedPaths: [], onUpload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [vid("one.mp4")] } });
    const retry = await screen.findByRole("button", { name: ru.backings.uploadRetry });
    expect(screen.getByRole("alert")).toHaveTextContent(ru.backings.uploadError);
    expect(screen.queryByRole("button", { name: ru.backings.show })).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  });

  it("does not collapse while a failed upload is on screen", async () => {
    const onUpload = vi.fn().mockRejectedValue(new Error("net"));
    renderBlock({ onUpload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [vid("one.mp4"), vid("two.mp4")] } });
    expect(await screen.findAllByRole("button", { name: ru.backings.uploadRetry })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: ru.backings.hide }));
    expect(screen.getAllByRole("button", { name: ru.backings.uploadRetry })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: ru.backings.dismissUpload("one.mp4") }));
    fireEvent.click(screen.getByRole("button", { name: ru.backings.dismissUpload("two.mp4") }));
    expect(screen.getByText(ru.backings.countLine(2))).toBeInTheDocument();
  });

  it("picks the most recently used one as «Последняя»", () => {
    expect(lastUsedBackingPath([a, b])).toBe(b.path);
    expect(lastUsedBackingPath([a])).toBeUndefined();
  });

  it("collapses to one line when there is at least one подложка", () => {
    renderBlock({}, { expand: false });
    expect(screen.getByText(ru.backings.countLine(2))).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: ru.backings.show });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.querySelector("svg")).toBeTruthy();
    expect(screen.queryByText(ru.backings.hint)).toBeNull();
    expect(screen.queryByText(ru.upload.examplesTitle)).toBeNull();
    expect(screen.queryByRole("button", { name: ru.backings.open("b.mp4") })).toBeNull();
    expect(screen.getByRole("region", { name: ru.backings.title }).className).toMatch(/min-w-0/);
  });

  it("expands on the summary row and collapses on a second tap", () => {
    renderBlock({}, { expand: false });
    const show = screen.getByRole("button", { name: ru.backings.show });
    expect(show).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(show);
    expect(screen.getByText(ru.backings.hint)).toBeInTheDocument();
    const hide = screen.getByRole("button", { name: ru.backings.hide });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hide);
    expect(screen.queryByText(ru.backings.hint)).toBeNull();
    expect(screen.getByText(ru.backings.countLine(2))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.backings.show })).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the full «Подложки для видео: N» title when the list is open", () => {
    renderBlock();
    const title = screen.getByRole("heading", { name: ru.backings.countLine(2) });
    expect(title).toBeInTheDocument();
    expect(title.className).not.toMatch(/truncate/);
    const selected = screen.getByText(ru.backings.selectedCount(1));
    expect(selected.className).toMatch(/text-\[11px\]/);
    expect(selected.parentElement?.className).toMatch(/pl-\[2\.625rem\]/);
  });

  it("does not truncate the collapsed row title and wraps the upload button underneath on a narrow screen", () => {
    renderBlock({}, { expand: false });
    const title = screen.getByText(ru.backings.countLine(2));
    expect(title.className).not.toMatch(/truncate/);
    expect(title.parentElement?.className).toMatch(/w-full/);
    const row = title.closest("div");
    expect(row?.className).toMatch(/flex-col/);
  });

  it("lets «Загрузить ещё» start a gallery build when onUploadMore is set", () => {
    const onUploadMore = vi.fn();
    renderBlock({ onUploadMore }, { expand: false });
    const btn = screen.getByRole("button", { name: ru.backings.uploadMore });
    expect(btn.tagName).toBe("BUTTON");
    fireEvent.click(btn);
    expect(onUploadMore).toHaveBeenCalledTimes(1);
  });

  it("paints «Загрузить ещё» with the same lime and dark text as the main CTA", () => {
    renderBlock({}, { expand: false });
    const btn = screen.getByRole("button", { name: ru.backings.uploadMore });
    expect(btn.className).toMatch(/bg-peach/);
    expect(btn.className).toMatch(/text-peach-foreground/);
    expect(btn.className).toMatch(/hover:brightness-105/);
    expect(btn.className).toMatch(/active:brightness-95/);
    expect(btn.className).not.toMatch(/bg-brand(?:\s|$)/);
    expect(btn.className).not.toMatch(/text-brand-foreground/);
  });

  it("toggles from the keyboard because the summary row is a button", () => {
    renderBlock({}, { expand: false });
    const show = screen.getByRole("button", { name: ru.backings.show });
    show.focus();
    expect(show).toHaveFocus();
    fireEvent.click(show);
    expect(screen.getByRole("button", { name: ru.backings.hide })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows the first available poster in the collapsed thumbnail", () => {
    const noPoster = { ...a, lastUsedAt: "2026-11-09T00:00:00Z" };
    const withPoster = { ...b, lastUsedAt: null, posterUrl: "https://x/b-poster.jpg" };
    renderBlock({ backings: [noPoster, withPoster], selectedPaths: [noPoster.path] }, { expand: false });
    const img = screen.getByRole("region", { name: ru.backings.title }).querySelector("img");
    expect(img).toHaveAttribute("src", "https://x/b-poster.jpg");
  });

  it("shows a neutral icon in the collapsed row when no poster exists", () => {
    renderBlock({ backings: [a], selectedPaths: [a.path] }, { expand: false });
    const region = screen.getByRole("region", { name: ru.backings.title });
    expect(region.querySelector("img")).toBeNull();
    expect(region.querySelector("video")).toBeNull();
    expect(region.querySelector("svg")).toBeTruthy();
  });


  it("picks a подложка with a poster for the summary thumbnail", () => {
    const noPoster = { ...a };
    const withPoster = { ...b, posterUrl: "https://x/b-poster.jpg" };
    const fallbackOnly = { ...a, path: "u/3-c.mp4", name: "c.mp4", url: "https://x/c.mp4", fallbackPosterUrl: "https://x/c-fallback.jpg" };
    expect(summaryBacking([noPoster, withPoster], [noPoster.path], noPoster.path)?.posterUrl).toBe("https://x/b-poster.jpg");
    expect(summaryBacking([noPoster], [noPoster.path], undefined)?.path).toBe(noPoster.path);
    expect(summaryBacking([noPoster, fallbackOnly], [noPoster.path], undefined)?.fallbackPosterUrl).toBe("https://x/c-fallback.jpg");
    expect(summaryBacking([withPoster, fallbackOnly], [fallbackOnly.path], undefined)?.fallbackPosterUrl).toBe("https://x/c-fallback.jpg");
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
          vid("one.mp4", "video/mp4"),
          vid("two.mp4", "video/mp4"),
          new File(["c"], "skip.pdf", { type: "application/pdf" }),
        ],
      },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.backings.someSkipped(1));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText(ru.backings.uploading(12))).toHaveLength(2);
  });

  it("uploads several videos dropped onto the block", async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    renderBlock({ onUpload }, { expand: false });
    fireEvent.drop(screen.getByRole("region", { name: ru.backings.title }), {
      dataTransfer: {
        types: ["Files"],
        files: [
          vid("one.mp4", "video/mp4"),
          vid("two.MOV", ""),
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

describe("GalleryHooksStep («Ролики с заголовками»)", () => {
  function renderStep(
    selected = [b, a],
    demoRemaining?: number,
    autopilot?: Parameters<typeof GalleryHooksStep>[0]["autopilot"],
  ) {
    const onApply = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GalleryHooksStep
          nicheLabel="Эксперт"
          hasNiche
          selected={selected}
          demoRemaining={demoRemaining}
          onOpenNiche={vi.fn()}
          onApply={onApply}
          autopilot={autopilot}
        />
      </LangProvider>,
    );
    return onApply;
  }

  it("has only the «Изменить профиль» link and «Создать видео», no upload zone", () => {
    renderStep();
    expect(screen.getByTestId("studio-choice")).toBeInTheDocument();
    expect(screen.queryByText(/Хуки напишем под твоё направление/)).toBeNull();
    expect(screen.getByRole("button", { name: ru.gallery.nicheChange })).toBeInTheDocument();
    expect(screen.queryByText(ru.upload.pickFiles)).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole("button", { name: ru.gallery.apply })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ru.backings.enableAutopilot })).toBeNull();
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

  it("shows «Включить автопилот» when it is off and turns it on", () => {
    const onEnable = vi.fn();
    const onOpen = vi.fn();
    renderStep([b], undefined, {
      enabled: false,
      available: true,
      tomorrowReady: 0,
      tomorrowNeeded: 3,
      busy: false,
      onEnable,
      onOpen,
    });
    const enable = screen.getByRole("button", { name: ru.backings.enableAutopilot });
    expect(enable).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.gallery.apply })).toBeInTheDocument();
    expect(screen.queryByTestId("autopilot-indicator")).toBeNull();
    fireEvent.click(enable);
    expect(onEnable).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows the «Автопилот включён» indicator when it is on, opening Profile", () => {
    const onEnable = vi.fn();
    const onOpen = vi.fn();
    renderStep([b], undefined, {
      enabled: true,
      available: true,
      tomorrowReady: 2,
      tomorrowNeeded: 3,
      busy: false,
      onEnable,
      onOpen,
    });
    expect(screen.queryByRole("button", { name: ru.backings.enableAutopilot })).toBeNull();
    expect(screen.getByText(ru.backings.autopilotOnLabel)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotTomorrow(2, 3))).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-indicator"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onEnable).not.toHaveBeenCalled();
  });
});

describe("SharedBackingsView: тумблер «Сделать со всеми подложками» включён", () => {
  it("свёрнутый блок: заголовок «Используются все подложки: N»", () => {
    renderBlock({ backings: [b, a], selectedPaths: [b.path, a.path], useAll: true }, { expand: false });
    expect(screen.getByText("Используются все подложки: 2")).toBeTruthy();
    expect(screen.queryByText("Подложки для видео: 2")).toBeNull();
  });

  it("раскрытый блок: «Отмечены все», все галочки стоят и ручной выбор закрыт", () => {
    const props = renderBlock({ backings: [b, a], selectedPaths: [b.path, a.path], useAll: true });
    expect(screen.getByText("Используются все подложки: 2")).toBeTruthy();
    expect(screen.getByText("Отмечены все")).toBeTruthy();
    const picks = screen.getAllByRole("button", { name: /включено «Сделать со всеми подложками»/ });
    expect(picks).toHaveLength(2);
    for (const pick of picks) {
      expect(pick.getAttribute("aria-pressed")).toBe("true");
      expect(pick.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(pick);
    }
    expect(props.onToggle).not.toHaveBeenCalled();
  });
});
