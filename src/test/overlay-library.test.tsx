import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OverlayLibrary, type OverlayLibraryApi } from "@/components/cabinet/OverlayLibrary";
import { MyContentHeader } from "@/components/cabinet/MyContentTabs";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

function makeApi(overrides: Partial<OverlayLibraryApi> = {}): OverlayLibraryApi {
  return {
    list: vi.fn(async () => ({
      ok: true as const,
      items: [
        {
          id: "ov-1",
          fileName: "cafe-walk.mp4",
          filePath: "u1/ov-1.mp4",
          fileSize: 2048,
          contentType: "video/mp4",
          previewUrl: "https://example.com/ov-1.jpg",
          videoUrl: "https://example.com/ov-1.mp4",
          duration: 6.2,
          usedCount: 2,
          lastUsedAt: null,
          createdAt: "2026-12-22T08:00:00Z",
        },
      ],
    })),
    status: vi.fn(async () => ({
      ok: true as const,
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
    uploadInit: vi.fn(async () => ({
      ok: true as const,
      overlayId: "ov-2",
      filePath: "u1/ov-2.mp4",
      uploadUrl: "https://example.com/upload",
      token: "tok",
    })),
    uploadFile: vi.fn(async () => true),
    confirm: vi.fn(async () => ({
      ok: true as const,
      overlay: {
        id: "ov-2",
        fileName: "night-car.mp4",
        filePath: "u1/ov-2.mp4",
        fileSize: 1024,
        contentType: "video/mp4",
        previewUrl: null,
        videoUrl: "https://example.com/ov-2.mp4",
        duration: 5.8,
        usedCount: 0,
        lastUsedAt: null,
        createdAt: "2026-12-22T09:00:00Z",
      },
    })),
    remove: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
}

describe("OverlayLibrary & MyContent «Подложки» tab", () => {
  it("renders overlays with duration and supports soft-delete confirmation", async () => {
    const api = makeApi();
    render(<OverlayLibrary api={api} />);
    await screen.findByTestId("overlay-card-ov-1");
    expect(screen.getByText("cafe-walk.mp4")).toBeInTheDocument();
    expect(screen.getByText("6.2 сек")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-library-quota")).toHaveTextContent("Загружено 1 из 5 в демо-доступе");

    fireEvent.click(screen.getByTestId("overlay-delete-ov-1"));
    fireEvent.click(screen.getByTestId("overlay-confirm-delete-ov-1"));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith({ overlayId: "ov-1" }));
    expect(screen.queryByTestId("overlay-card-ov-1")).toBeNull();
  });

  it("shows Subscription button when demo 5-file limit is reached", async () => {
    const api = makeApi({
      status: vi.fn(async () => ({
        ok: true as const,
        status: {
          plan: "demo" as const,
          uploadsCount: 5,
          uploadsLimit: 5,
          uploadsLeft: 0,
          autogenToday: 0,
          autogenLimit: 0,
          autopilotAvailable: false,
          autopilotOn: false,
        },
      })),
    });
    render(<OverlayLibrary api={api} />);
    await screen.findByTestId("overlay-library-subscribe");
    expect(screen.queryByTestId("overlay-library-upload")).toBeNull();
  });

  it("renders «Подложки» tab inside MyContentHeader and switches to it", () => {
    const onPick = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContentHeader active="all" activeFilter="all" onPick={onPick} />
      </LangProvider>,
    );
    const tab = screen.getByTestId("content-tab-overlays");
    expect(tab).toHaveTextContent("Подложки");
    fireEvent.click(tab);
    expect(onPick).toHaveBeenCalledWith("overlays");
  });
});
