import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MyContent } from "@/components/cabinet/MyContent";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { clearGeneratedCache } from "@/lib/generated-cache";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn(async () => ({
    ok: true,
    live: false,
    items: [
      {
        id: "gen-img-1",
        kind: "image",
        model: "nano-banana-2",
        prompt: "Обложка для поста #reels #маркетинг",
        params: { size: "1080x1920" },
        status: "ready",
        url: "https://storage.test/img-1.jpg",
        live: false,
        aspect: "9:16",
        hidden: false,
        createdAt: "2026-12-18T10:00:00Z",
      },
      {
        id: "gen-vid-pending",
        kind: "video",
        model: "seedance-2-fast",
        prompt: "Ролик в работе",
        params: {},
        status: "processing",
        url: null,
        live: true,
        aspect: "9:16",
        hidden: false,
        createdAt: "2026-12-18T11:00:00Z",
      },
    ],
  })),
  setGeneratedHidden: vi.fn(async () => ({ ok: true })),
  updateCarousel: vi.fn(),
}));

const nowMs = Date.parse("2026-12-18T12:00:00Z");

const reel = (id: string, hook: string, publishStatus: CabinetCalendarItem["publishStatus"], scheduledFor: string): CabinetCalendarItem => ({
  id,
  hook,
  caption: "Подпись к ролику",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  publishStatus,
  scheduledFor,
  url: "https://storage.test/" + id + ".mp4",
  downloadUrl: "https://storage.test/" + id + ".mp4",
  createdAt: "2026-12-18T09:00:00Z",
});

afterEach(() => {
  cleanup();
  clearGeneratedCache();
});

describe("«Мой контент» (Вариант 1 — единая медиа-витрина и шторка действий)", () => {
  it("показывает 4/2-колоночную сетку, фильтр «Готово к выходу» и открывает шторку для генерации и ролика", async () => {
    const onOpenProduction = vi.fn();
    const items: CabinetCalendarItem[] = [
      reel("r-ready", "Ролик в плане", "none", "2026-12-20T10:00:00+03:00"),
      reel("r-pub", "Опубликованный ролик", "published", "2026-12-17T10:00:00+03:00"),
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContent
          items={items}
          nowMs={nowMs}
          views={new Map()}
          reelCard={(it) => <div data-testid="mock-reel-actions">Действия: {it.hook}</div>}
          onOpenDay={() => {}}
          onOpenProduction={onOpenProduction}
        />
      </LangProvider>,
    );

    const contentGrid = await screen.findByTestId("content-grid");
    expect(contentGrid).toHaveClass("grid-cols-2", "lg:grid-cols-4");
    expect(within(contentGrid).getAllByTestId("content-card")).toHaveLength(2);

    const libraryGrid = screen.getByTestId("library-grid");
    expect(within(libraryGrid).getAllByRole("listitem")).toHaveLength(2);

    // Фильтр «Готово к выходу» оставляет только готовые к публикации элементы
    const readyBtn = screen.getByTestId("content-filter-ready-only");
    expect(readyBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(readyBtn);
    expect(readyBtn).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByTestId("content-grid")).getAllByTestId("content-card")).toHaveLength(1);
    expect(within(screen.getByTestId("library-grid")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByText("Ролик в плане").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Опубликованный ролик")).toBeNull();

    // Клик по карточке генерации открывает шторку с хештегами и кнопкой «Скачать»
    fireEvent.click(within(screen.getByTestId("content-grid")).getAllByRole("button")[0]!);
    const detail = await screen.findByTestId("content-detail");
    expect(within(detail).getByText("#reels")).toBeInTheDocument();
    expect(within(detail).getByText("#маркетинг")).toBeInTheDocument();
    expect(screen.getByTestId("content-item-drawer")).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId("content-item-drawer")).getAllByRole("button", { name: "Закрыть" })[0]!);
    await waitFor(() => expect(screen.queryByTestId("content-detail")).toBeNull());

    // Клик по карточке ролика открывает шторку с действиями reelCard
    fireEvent.click(within(screen.getByTestId("library-grid")).getAllByRole("button")[0]!);
    const panel = await screen.findByTestId("library-panel");
    expect(within(panel).getByTestId("mock-reel-actions")).toHaveTextContent("Действия: Ролик в плане");
  });
});
