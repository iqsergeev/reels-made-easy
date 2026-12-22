import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OkiOverlayFunnelEntry, type OverlayFunnelApi } from "@/components/cabinet/OkiOverlayFunnelEntry";
import { OverlayLibrary, type OverlayLibraryApi } from "@/components/cabinet/OverlayLibrary";
import { MyContentHeader, READY_FILTERS } from "@/components/cabinet/MyContentTabs";
import { LangProvider } from "@/lib/i18n";
import {
  buildVideoPreviewSrc,
  formatOverlayUploadProgress,
  resolveOverlayMime,
  validateOverlayFileBeforeUpload,
} from "@/lib/overlay-upload-client";
import type { OverlayUpsellStatus, UserOverlayItem } from "@/lib/overlays.server";

afterEach(cleanup);

function demoStatus(uploadsCount = 1): OverlayUpsellStatus {
  return {
    plan: "demo",
    uploadsCount,
    uploadsLimit: 5,
    uploadsLeft: Math.max(0, 5 - uploadsCount),
    autogenToday: 0,
    autogenLimit: 0,
    autopilotAvailable: false,
    autopilotOn: false,
  };
}

function makeItem(overrides: Partial<UserOverlayItem> = {}): UserOverlayItem {
  return {
    id: "ov-1",
    fileName: "IMG_2888.MOV",
    filePath: "u1/ov-1.mov",
    fileSize: 5_000_000,
    contentType: "video/quicktime",
    previewUrl: null,
    videoUrl: "https://cdn.example/ov-1.mov",
    duration: null,
    usedCount: 0,
    lastUsedAt: null,
    createdAt: "2026-12-22T19:30:00Z",
    ...overrides,
  };
}

describe("Загрузка подложек: фикс confirmOverlayUpload, прогресс-бар, превью и импорт из Моего контента", () => {
  it("confirmOverlayUpload не вызывает .update({}) при пустом patch", () => {
    const src = readFileSync("src/lib/overlays.functions.ts", "utf8");
    expect(src).toContain("if (Object.keys(patch).length === 0)");
    expect(src).toContain("return { ok: true, overlay: await signOverlayItem(db, existing as UserOverlayRow) };");
  });

  it("хелперы MIME, валидации, прогресса и #t=0.1 превью работают корректно", () => {
    expect(resolveOverlayMime({ name: "IMG_2888.MOV", type: "" })).toBe("video/quicktime");
    expect(resolveOverlayMime({ name: "clip.webm", type: "" })).toBe("video/webm");
    expect(resolveOverlayMime({ name: "clip.mp4", type: "video/mp4; codecs=avc1" })).toBe("video/mp4");
    expect(validateOverlayFileBeforeUpload({ name: "huge.mp4", size: 200 * 1024 * 1024, type: "video/mp4" })).toContain("150 МБ");
    expect(validateOverlayFileBeforeUpload({ name: "doc.pdf", size: 1024, type: "application/pdf" })).toContain("MP4");
    expect(validateOverlayFileBeforeUpload({ name: "ok.mov", size: 5_000_000, type: "" })).toBeNull();
    expect(formatOverlayUploadProgress({ index: 1, total: 3, percent: 45, phase: "uploading" })).toBe("Загружаю 1 из 3 · 45%");
    expect(formatOverlayUploadProgress({ index: 1, total: 1, percent: 100, phase: "saving" })).toBe("Сохраняю...");
    expect(buildVideoPreviewSrc("https://cdn.example/a.mp4")).toBe("https://cdn.example/a.mp4#t=0.1");
    expect(buildVideoPreviewSrc("https://cdn.example/a.mp4#t=0.5")).toBe("https://cdn.example/a.mp4#t=0.5");
  });

  it("OkiOverlayFunnelEntry показывает прогресс-бар, не зависает при ошибке PUT и вызывает cleanup", async () => {
    let resolvePut!: (v: boolean) => void;
    const cleanupSpy = vi.fn(async () => ({ ok: true }));
    const api: OverlayFunnelApi = {
      list: vi.fn(async () => ({ ok: true as const, items: [] })),
      status: vi.fn(async () => ({ ok: true as const, status: demoStatus(0) })),
      uploadInit: vi.fn(async () => ({
        ok: true as const,
        overlayId: "ov-new",
        filePath: "u1/ov-new.mp4",
        uploadUrl: "https://storage.example/put",
        token: "tok",
      })),
      uploadFile: vi.fn((_url, _file, onProgress) => {
        onProgress?.(45);
        return new Promise<boolean>((r) => {
          resolvePut = r;
        });
      }),
      confirm: vi.fn(async () => ({ ok: true as const, overlay: makeItem({ id: "ov-new" }) })),
      cleanup: cleanupSpy,
    };

    render(<OkiOverlayFunnelEntry api={api} />);
    const input = await screen.findByTestId("overlay-funnel-file-input");
    const file = new File(["video-bytes"], "test.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [file] } });

    const progress = await screen.findByTestId("overlay-funnel-progress");
    expect(progress).toHaveAttribute("aria-valuenow", "45");
    expect(progress).toHaveTextContent("Загружаю 1 из 1 · 45%");

    // Симулируем сбой PUT - кнопка должна отвиснуть, показать ошибку и подчистить запись
    resolvePut(false);
    await screen.findByTestId("overlay-funnel-error");
    expect(cleanupSpy).toHaveBeenCalledWith({ overlayId: "ov-new" });
    expect(screen.queryByTestId("overlay-funnel-progress")).toBeNull();
    expect(screen.getByTestId("overlay-funnel-upload-btn")).not.toBeDisabled();
  });

  it("OkiOverlayFunnelEntry рендерит 9:16 карточки с #t=0.1 превью и позволяет выбрать видео из Моего контента", async () => {
    const importedOverlay = makeItem({ id: "ov-gen-1", fileName: "Моё сгенерированное.mp4", duration: 6.5 });
    const api: OverlayFunnelApi = {
      list: vi.fn(async () => ({ ok: true as const, items: [makeItem()] })),
      status: vi.fn(async () => ({ ok: true as const, status: demoStatus(1) })),
      uploadInit: vi.fn(),
      uploadFile: vi.fn(),
      confirm: vi.fn(),
      listGeneratedVideos: vi.fn(async () => ({
        ok: true as const,
        items: [
          {
            id: "gen-1",
            title: "Ролик из Моего контента",
            videoUrl: "https://cdn.example/gen-1.mp4",
            posterUrl: null,
            duration: 6.5,
            createdAt: "2026-12-22T19:00:00Z",
          },
        ],
      })),
      importFromContent: vi.fn(async () => ({ ok: true as const, overlay: importedOverlay })),
    };

    render(<OkiOverlayFunnelEntry api={api} />);
    const card = await screen.findByTestId("overlay-funnel-pick-ov-1");
    const vid = card.querySelector("video");
    expect(vid).not.toBeNull();
    expect(vid?.getAttribute("src")).toBe("https://cdn.example/ov-1.mov#t=0.1");

    // Открываем выбор из Моего контента и импортируем ролик в 1 клик
    fireEvent.click(screen.getByTestId("overlay-funnel-pick-content"));
    const importBtn = await screen.findByTestId("overlay-funnel-import-gen-1");
    fireEvent.click(importBtn);

    await waitFor(() => expect(api.importFromContent).toHaveBeenCalledWith({ contentId: "gen-1" }));
    const newCard = await screen.findByTestId("overlay-funnel-pick-ov-gen-1");
    expect(newCard).toHaveAttribute("aria-pressed", "true");
  });

  it("OverlayLibrary использует #t=0.1, подтягивает длительность из onLoadedMetadata и имеет pb-40", async () => {
    const api: OverlayLibraryApi = {
      list: vi.fn(async () => ({ ok: true as const, items: [makeItem()] })),
      status: vi.fn(async () => ({ ok: true as const, status: demoStatus(1) })),
      uploadInit: vi.fn(),
      uploadFile: vi.fn(),
      confirm: vi.fn(),
      remove: vi.fn(async () => ({ ok: true })),
    };

    render(<OverlayLibrary api={api} />);
    const card = await screen.findByTestId("overlay-card-ov-1");
    expect(screen.getByTestId("overlay-library").className).toContain("pb-40");
    const vid = card.querySelector("video");
    expect(vid?.getAttribute("src")).toBe("https://cdn.example/ov-1.mov#t=0.1");
    expect(card).toHaveTextContent("-");

    // Подставляем duration и триггерим loadedmetadata - прочерк меняется на секунды
    Object.defineProperty(vid!, "duration", { value: 7.4, configurable: true });
    fireEvent.loadedMetadata(vid!);
    await waitFor(() => expect(card).toHaveTextContent("7.4 сек"));
  });

  it("Мой контент: вкладка «Все» первая в ряду, порядок Все -> Видео -> Картинки -> Карусели -> Шаблоны -> Подложки -> Скрытые", () => {
    expect(READY_FILTERS[0]).toBe("all");
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContentHeader active="all" activeFilter="all" onPick={vi.fn()} />
      </LangProvider>,
    );
    const tabs = Array.from(screen.getByTestId("content-filters").querySelectorAll("[role=tab]")).map((el) =>
      (el.textContent ?? "").replace(/\d+$/, ""),
    );
    expect(tabs).toEqual(["Все", "Видео", "Картинки", "Карусели", "Шаблоны", "Подложки", "Скрытые"]);
    expect(screen.getByTestId("content-tab-all").getAttribute("aria-selected")).toBe("true");
  });
});
