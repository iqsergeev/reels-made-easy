import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReadyReelsGrid } from "@/components/cabinet/ReadyReelsGrid";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

const nowMs = Date.parse("2026-11-18T21:00:00+03:00");

function item(partial: Partial<CabinetCalendarItem> & Pick<CabinetCalendarItem, "id">): CabinetCalendarItem {
  return {
    hook: `Хук ${partial.id}`,
    caption: "Подпись",
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "regular",
    scheduledFor: "2026-11-18T09:00:00+03:00",
    publishStatus: "none",
    url: `https://x/${partial.id}.mp4`,
    downloadUrl: `https://x/${partial.id}.dl.mp4`,
    createdAt: "2026-11-18T08:00:00+03:00",
    ...partial,
  };
}

function renderGrid(items: CabinetCalendarItem[], hideRecent = false) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReadyReelsGrid items={items} nowMs={nowMs} hideRecent={hideRecent} />
    </LangProvider>,
  );
}

afterEach(() => cleanup());

describe("ReadyReelsGrid", () => {
  it("не показывает опубликованные ролики - они живут в «Архиве»", () => {
    renderGrid([
      item({ id: "open" }),
      item({ id: "out", hook: "Уже вышел", publishStatus: "published" }),
    ]);
    expect(screen.getByRole("button", { name: `${ru.calendar.watch}: Хук open` })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `${ru.calendar.watch}: Уже вышел` })).toBeNull();
  });

  it("свежие ролики за сегодня и вчера стоят в слайдере", () => {
    renderGrid([
      item({ id: "today", hook: "Сегодня", createdAt: "2026-11-18T10:00:00+03:00" }),
      item({ id: "yest", hook: "Вчера", createdAt: "2026-11-17T09:00:00+03:00" }),
    ]);
    expect(screen.getByLabelText(ru.gallery.recentSlider)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${ru.calendar.watch}: Сегодня` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${ru.calendar.watch}: Вчера` })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ru.gallery.olderToggle(1) })).toBeNull();
  });

  it("в «Цехе» слайдера «Свежие ролики» нет", () => {
    renderGrid(
      [item({ id: "today", hook: "Сегодня", createdAt: "2026-11-18T10:00:00+03:00" })],
      true,
    );
    expect(screen.queryByLabelText(ru.gallery.recentSlider)).toBeNull();
    expect(screen.queryByRole("button", { name: `${ru.calendar.watch}: Сегодня` })).toBeNull();
  });

  it("старые ролики прячет в один блок и листает по 5", () => {
    const older = Array.from({ length: 7 }, (_, i) =>
      item({
        id: `old${i + 1}`,
        hook: `Старый ${i + 1}`,
        createdAt: `2026-11-${String(16 - i).padStart(2, "0")}T10:00:00+03:00`,
      }),
    );
    renderGrid([item({ id: "today", hook: "Сегодня", createdAt: "2026-11-18T10:00:00+03:00" }), ...older]);
    const watch = (hook: string) => screen.queryByRole("button", { name: `${ru.calendar.watch}: ${hook}` });
    expect(watch("Сегодня")).toBeInTheDocument();
    expect(watch("Старый 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ru.gallery.olderToggle(7) }));
    expect(watch("Старый 1")).toBeInTheDocument();
    expect(watch("Старый 5")).toBeInTheDocument();
    expect(watch("Старый 6")).toBeNull();
    expect(screen.getByText(ru.gallery.olderPage(1, 2, 7))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.gallery.olderNext }));
    expect(watch("Старый 6")).toBeInTheDocument();
    expect(watch("Старый 7")).toBeInTheDocument();
    expect(watch("Старый 1")).toBeNull();
    expect(screen.getByText(ru.gallery.olderPage(2, 2, 7))).toBeInTheDocument();
  });
});
