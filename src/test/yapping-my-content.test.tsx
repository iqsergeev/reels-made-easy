import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MyContent } from "@/components/cabinet/MyContent";
import { LangProvider } from "@/lib/i18n";
import { clearGeneratedCache } from "@/lib/generated-cache";
import { clearYappingPreviewCache, rememberYappingPreview } from "@/lib/yapping-preview-cache";
import { listGeneratedContent } from "@/lib/content.functions";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn(async () => ({
    ok: true,
    live: false,
    items: [{
      id: "own-recording",
      kind: "video",
      model: "yapping-recording",
      prompt: "",
      params: {},
      status: "ready",
      url: "https://storage.test/yapping-recordings/owner/take.webm?token=synthetic",
      live: false,
      aspect: null,
      hidden: false,
      createdAt: "2026-12-17T18:20:00Z",
    }],
  })),
  setGeneratedHidden: vi.fn(),
  updateCarousel: vi.fn(),
}));

afterEach(() => { cleanup(); clearGeneratedCache(); clearYappingPreviewCache(); });

it("opens a ready Яппинг recording with a full frame and downloads the actual format, not as AI reference", async () => {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MyContent items={[]} nowMs={Date.parse("2026-12-17T18:30:00Z")} views={new Map()} initialFilter="videos" reelCard={() => null} onOpenDay={() => {}} />
    </LangProvider>,
  );
  const card = await screen.findByTestId("content-card");
  expect(within(card).getByText("Запись Яппинга")).toBeInTheDocument();
  expect(card.querySelector("video")).toHaveClass("object-contain");
  const download = within(card).getByRole("link", { name: "Скачать" });
  expect(download).toHaveAttribute("download", "xreels-yapping.webm");
  expect(download.getAttribute("href")).toContain("download=xreels-yapping.webm");
  fireEvent.click(within(card).getByRole("button", { name: /Запись Яппинга/ }));
  const detail = await screen.findByTestId("content-detail");
  expect(detail.querySelector("video")?.controls).toBe(true);
  expect(within(detail).queryByRole("button", { name: "Использовать как референс" })).toBeNull();
});

it("shows a saved Яппинг poster immediately and still plays the recording in the drawer", async () => {
  vi.mocked(listGeneratedContent).mockResolvedValueOnce({
    ok: true,
    live: true,
    items: [{
      id: "own-recording",
      kind: "video",
      model: "yapping-recording",
      prompt: "",
      params: { poster_path: "owner/own-recording.jpg" },
      status: "ready",
      url: "https://storage.test/yapping-recordings/owner/take.webm?token=synthetic",
      posterUrl: "https://storage.test/reel-posters/owner/own-recording.jpg?token=poster",
      live: false,
      aspect: null,
      hidden: false,
      createdAt: "2026-12-17T18:20:00Z",
    }],
  });
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MyContent items={[]} nowMs={Date.parse("2026-12-17T18:30:00Z")} views={new Map()} initialFilter="videos" reelCard={() => null} onOpenDay={() => {}} />
    </LangProvider>,
  );
  const card = await screen.findByTestId("content-card");
  const poster = card.querySelector("[data-reel-poster]");
  expect(poster).toHaveAttribute("src", "https://storage.test/reel-posters/owner/own-recording.jpg?token=poster");
  fireEvent.click(within(card).getByRole("button", { name: /Запись Яппинга/ }));
  const detail = await screen.findByTestId("content-detail");
  expect(detail.querySelector("video")?.getAttribute("src")).toContain("take.webm");
  expect(detail.querySelector("video")?.controls).toBe(true);
});

it("uses the local take preview right after saving, before the remote file is fetched", async () => {
  rememberYappingPreview("own-recording", { poster: "data:image/jpeg;base64,abc", videoUrl: "blob:https://xreels.one/local-take" });
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MyContent items={[]} nowMs={Date.parse("2026-12-17T18:30:00Z")} views={new Map()} initialFilter="videos" reelCard={() => null} onOpenDay={() => {}} />
    </LangProvider>,
  );
  const card = await screen.findByTestId("content-card");
  expect(card.querySelector("[data-reel-poster]")).toHaveAttribute("src", "data:image/jpeg;base64,abc");
});
