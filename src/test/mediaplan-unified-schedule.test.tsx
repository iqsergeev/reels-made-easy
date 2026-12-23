import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { GeneratedItem } from "@/lib/content.functions";
import { LangProvider } from "@/lib/i18n";
import { clearGeneratedCache } from "@/lib/generated-cache";

const scheduleMock = vi.fn(async (arg: { data: { id: string; scheduledFor: string | null } }) => ({
  ok: true as const,
  scheduledFor: arg.data.scheduledFor,
}));

vi.mock("@/lib/content.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content.functions")>();
  return {
    ...actual,
    listGeneratedContent: vi.fn(async () => ({ ok: true as const, items: [] })),
    scheduleGeneratedContent: (arg: { data: { id: string; scheduledFor: string | null } }) => scheduleMock(arg),
  };
});

afterEach(() => {
  cleanup();
  clearGeneratedCache();
  scheduleMock.mockClear();
  window.history.replaceState(null, "", "/cabinet");
});

const now = new Date("2026-12-23T08:00:00+03:00");

function makeGen(overrides: Partial<GeneratedItem> = {}): GeneratedItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "video",
    model: "veo-3",
    prompt: "- Кинематографичный дождь в неоновом городе",
    params: { mediaplan_at: "2026-12-23T09:00:00.000Z" }, // 12:00 MSK
    status: "ready",
    live: true,
    aspect: "9:16",
    hidden: false,
    createdAt: "2026-12-23T05:00:00.000Z",
    url: "https://cdn.example/rain.mp4",
    posterUrl: "/api/content/poster?id=11111111-1111-4111-8111-111111111111",
    ...overrides,
  };
}

function makeReel(id: string, scheduledFor: string, hook: string): CabinetCalendarItem {
  return {
    id,
    hook,
    caption: hook,
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "regular",
    scheduledFor,
    publishStatus: "",
    url: "https://cdn.example/reel.mp4",
    downloadUrl: "https://cdn.example/reel.mp4",
  };
}

describe("Единое расписание Медиаплана (без отдельного блока «Картинки, карусели и видео»)", () => {
  it("показывает запланированное видео прямо в колонке «Выходы по дням» на 23 дек 12:00, считает в отметках и не рендерит отдельный блок", () => {
    const gen = makeGen();
    const reels = [
      makeReel("r-1", "2026-12-23T09:00:00+03:00", "Утренний ролик"),
      makeReel("r-2", "2026-12-23T18:00:00+03:00", "Вечерний ролик"),
    ];

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          tab="calendar"
          items={reels}
          generatedItems={[gen]}
          autopostActive={true}
          connected={{ instagram: { username: "alex" }, tiktok: { username: "alex" } }}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );

    // Отдельного блока «Картинки, карусели и видео в плане» больше нет
    expect(screen.queryByTestId("mediaplan-generated")).toBeNull();
    expect(screen.queryByText(/Картинки, карусели и видео в плане/i)).toBeNull();

    // В недельной сетке есть 12:00, очищенная подпись без ведущего дефиса и JPEG-постер
    const week = screen.getByTestId("mediaplan-week");
    expect(within(week).getAllByText("12:00").length).toBeGreaterThan(0);
    expect(within(week).getAllByText("Кинематографичный дождь в неоновом городе").length).toBeGreaterThan(0);
    const preview = within(week).getAllByTestId("mediaplan-generated-preview")[0]!;
    expect(preview.tagName).toBe("IMG");
    expect(preview.getAttribute("src")).toBe("/api/content/poster?id=11111111-1111-4111-8111-111111111111");

    // Счётчик дня на 23 дек учитывает все 3 публикации (2 ролика + 1 видео из Моего контента)
    const dec23Header = within(week).getByRole("button", { name: /23 дек.*3/i });
    expect(dec23Header).toBeTruthy();

    // В мобильной полосе дней на 23 дек горит точка (bg-background на активном сегодняшнем дне)
    const mobileWeek = screen.getByTestId("mediaplan-mobile-week");
    const mobileDec23 = within(mobileWeek).getByRole("button", { pressed: true });
    expect(mobileDec23.querySelector("span.rounded-full")?.className).not.toContain("bg-transparent");
  });

  it("в детальном виде дня НЕ показывает «В этот день роликов нет», если запланирован контент из «Моего контента», и даёт убрать из плана", async () => {
    window.history.replaceState({ calendarDay: "2026-12-23" }, "", "/cabinet?day=2026-12-23");
    const gen = makeGen();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          tab="calendar"
          items={[]}
          generatedItems={[gen]}
          autopostActive={true}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );

    const dayView = screen.getByTestId("mediaplan-day");
    expect(screen.queryByTestId("mediaplan-generated")).toBeNull();
    expect(within(dayView).queryByText(/В этот день роликов нет/i)).toBeNull();

    const card = within(dayView).getByTestId("mediaplan-generated-card");
    expect(card).toHaveTextContent("12:00");
    expect(card).toHaveTextContent("Кинематографичный дождь в неоновом городе");

    fireEvent.click(within(card).getByTestId("mediaplan-generated-remove"));
    await waitFor(() =>
      expect(scheduleMock).toHaveBeenCalledWith({
        data: { id: gen.id, scheduledFor: null },
      }),
    );
    await waitFor(() => expect(within(dayView).getByText(/В этот день роликов нет/i)).toBeTruthy());
  });

  it("монохром и стиль: без #2E2E2E, цветных акцентов и длинного тире в новых файлах", () => {
    for (const f of [
      "src/components/cabinet/GeneratedPlanCard.tsx",
      "src/lib/mediaplan-generated-item.ts",
    ]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(src, f).not.toMatch(/(?:bg|text|border|ring|from|to|via)-(?:emerald|green|lime|teal|sky|blue|indigo|violet|purple|fuchsia|yellow|amber|peach)/);
    }
    const cardSrc = readFileSync("src/components/cabinet/GeneratedPlanCard.tsx", "utf8");
    expect(cardSrc).not.toContain("—");
  });
});
