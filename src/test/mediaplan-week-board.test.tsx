import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MediaPlan } from "@/components/cabinet/MediaPlan";
import { moveScheduledToDay } from "@/lib/mediaplan";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const nowMs = new Date("2026-12-19T09:00:00+03:00").getTime();
const today = "2026-12-19";

const sampleItems: CabinetCalendarItem[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    hook: "Закат у моря - 3 ошибки",
    kind: "regular",
    caption: "Закат у моря - 3 ошибки",
    codeWord: "",
    reward: "",
    lang: "ru",
    scheduledFor: "2026-12-19T18:00:00+03:00",
    publishStatus: "draft",
    url: "",
    downloadUrl: "",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    hook: "Космос за 15 секунд",
    kind: "regular",
    caption: "Космос за 15 секунд",
    codeWord: "",
    reward: "",
    lang: "ru",
    scheduledFor: "2026-12-20T12:00:00+03:00",
    publishStatus: "published",
    url: "",
    downloadUrl: "",
  },
];

afterEach(() => {
  cleanup();
});

describe("moveScheduledToDay", () => {
  it("keeps Moscow HH:MM time when moving to another day", () => {
    const moved = moveScheduledToDay("2026-12-19T18:30:00+03:00", "2026-12-21");
    expect(moved).toBe(new Date("2026-12-21T18:30:00+03:00").toISOString());
  });

  it("uses fallback time when original scheduledFor is empty", () => {
    const moved = moveScheduledToDay("", "2026-12-21", "11:00");
    expect(moved).toBe(new Date("2026-12-21T11:00:00+03:00").toISOString());
  });
});

describe("MediaPlan Вариант 1 (Week Board + Views + Mobile Swipe)", () => {
  it("renders 7-column week board by default and switches between Неделя, Сетка, По площадкам", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MediaPlan
          items={sampleItems}
          nowMs={nowMs}
          today={today}
          connected={["instagram", "tiktok"]}
          handles={{ instagram: "alex.sergeev_live" }}
          views={null}
          slotsText="Слоты: 09:00, 13:00 и 18:00 по Москве"
          reelCard={(it) => <div key={it.id}>{it.hook}</div>}
          onOpenDay={() => undefined}
          onCreate={() => undefined}
        />
      </LangProvider>,
    );

    expect(screen.getByTestId("mediaplan-week")).toBeInTheDocument();
    expect(screen.getByTestId("mediaplan-mobile-week")).toBeInTheDocument();

    const views = screen.getByTestId("mediaplan-views");
    fireEvent.click(within(views).getByRole("tab", { name: "Сетка" }));
    expect(screen.getByTestId("mediaplan-grid-view")).toBeInTheDocument();

    fireEvent.click(within(views).getByRole("tab", { name: "По площадкам" }));
    expect(screen.getByTestId("mediaplan-platforms-view")).toBeInTheDocument();
  });

  it("calls onMoveReel when moving a planned reel via mobile quick move button", () => {
    const onMoveReel = vi.fn(async () => ({ ok: true as const }));
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MediaPlan
          items={sampleItems}
          nowMs={nowMs}
          today={today}
          connected={["instagram"]}
          handles={{ instagram: "alex.sergeev_live" }}
          views={null}
          slotsText="Слоты: 09:00, 13:00 и 18:00 по Москве"
          reelCard={(it) => <div key={it.id}>{it.hook}</div>}
          onOpenDay={() => undefined}
          onCreate={() => undefined}
          onMoveReel={onMoveReel}
        />
      </LangProvider>,
    );

    const mobile = screen.getByTestId("mediaplan-mobile-week");
    const nextBtn = within(mobile).getByRole("button", { name: "день ›" });
    fireEvent.click(nextBtn);
    expect(onMoveReel).toHaveBeenCalledWith("11111111-1111-1111-1111-111111111111", "2026-12-20");
  });

  it("switches mobile day on horizontal touch swipe without interfering with vertical scroll", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MediaPlan
          items={sampleItems}
          nowMs={nowMs}
          today={today}
          connected={["instagram"]}
          handles={{ instagram: "alex.sergeev_live" }}
          views={null}
          slotsText="Слоты: 09:00, 13:00 и 18:00 по Москве"
          reelCard={(it) => <div key={it.id}>{it.hook}</div>}
          onOpenDay={() => undefined}
          onCreate={() => undefined}
        />
      </LangProvider>,
    );

    const mobile = screen.getByTestId("mediaplan-mobile-week");
    expect(mobile).toHaveTextContent("Закат у моря - 3 ошибки");

    // Horizontal swipe left -> next day (Dec 20: «Космос за 15 секунд»)
    fireEvent.touchStart(mobile, { touches: [{ clientX: 280, clientY: 300 }] });
    fireEvent.touchEnd(mobile, { changedTouches: [{ clientX: 160, clientY: 310 }] });
    expect(mobile).toHaveTextContent("Космос за 15 секунд");
  });
});
