import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { MyContent } from "@/components/cabinet/MyContent";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { clearGeneratedCache } from "@/lib/generated-cache";
import { scheduleGeneratedContent } from "@/lib/content.functions";
import { rescheduleCalendarReel } from "@/lib/calendar-reel.functions";
import { defaultPlanSlot, formatPlanLabel, mskIso, mskParts } from "@/lib/mediaplan-send";

const gen = (id: string, kind: "image" | "carousel" | "video", params: Record<string, string> = {}) => ({
  id,
  kind,
  model: kind === "carousel" ? "carousel-designer" : kind === "image" ? "nano-banana-2" : "seedance-2-fast",
  prompt: "Контент " + id,
  params:
    kind === "carousel"
      ? { ...params, carousel: JSON.stringify({ topic: "Тема", slides: [{ title: "Карусель " + id, subtitle: "" }, { title: "2", subtitle: "" }], format: "designer", bgIds: [] }) }
      : params,
  status: "ready",
  url: kind === "carousel" ? null : "https://storage.test/" + id,
  live: false,
  aspect: "9:16",
  hidden: false,
  createdAt: "2026-12-18T10:00:00Z",
});

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn(async () => ({
    ok: true,
    live: false,
    items: [
      gen("img-1", "image"),
      gen("car-1", "carousel"),
      gen("vid-1", "video"),
      gen("img-planned", "image", { mediaplan_at: "2026-12-20T15:00:00.000Z" }),
    ],
  })),
  setGeneratedHidden: vi.fn(async () => ({ ok: true })),
  updateCarousel: vi.fn(),
  scheduleGeneratedContent: vi.fn(async ({ data }: { data: { scheduledFor: string | null } }) => ({ ok: true, scheduledFor: data.scheduledFor })),
}));
vi.mock("@/lib/calendar-reel.functions", () => ({ unscheduleCalendarReel: vi.fn(),
  rescheduleCalendarReel: vi.fn(async ({ data }: { data: { scheduledFor: string } }) => ({ ok: true, scheduledFor: data.scheduledFor })),
}));

const reel = (id: string, scheduledFor: string): CabinetCalendarItem => ({
  id,
  hook: "Ролик " + id,
  caption: "",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  publishStatus: "none",
  scheduledFor,
  url: "https://storage.test/" + id + ".mp4",
  downloadUrl: "https://storage.test/" + id + ".mp4",
  createdAt: "2026-12-18T09:00:00Z",
  approved: true,
});

afterEach(() => {
  cleanup();
  clearGeneratedCache();
  vi.clearAllMocks();
});

const renderIt = (items: CabinetCalendarItem[] = []) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MyContent items={items} nowMs={Date.now()} views={new Map()} reelCard={() => null} onOpenDay={() => {}} />
    </LangProvider>,
  );

const cardOf = (title: string) => screen.getAllByTestId("content-card").find((c) => c.textContent?.includes(title))!;

describe("«В медиаплан» в «Моём контенте»", () => {
  it("показывает кнопку «В медиаплан» у видео, карусели и картинки, а у запланированного - «В плане · дата»", async () => {
    renderIt();
    await screen.findByTestId("content-grid");
    for (const title of ["Контент img-1", "Карусель car-1", "Контент vid-1"]) {
      const btn = within(cardOf(title)).getByTestId("to-mediaplan");
      expect(btn).toHaveTextContent("В медиаплан");
      expect(btn).toHaveAttribute("data-planned", "false");
    }
    const planned = cardOf("Контент img-planned");
    const btn = within(planned).getByTestId("to-mediaplan");
    expect(btn).toHaveAttribute("data-planned", "true");
    expect(btn.textContent).toBe("В плане · " + formatPlanLabel("2026-12-20T15:00:00.000Z", "ru"));
    expect(btn.textContent).toContain("18:00");
    expect(within(planned).getByTestId("content-card-planned")).toHaveTextContent("В плане");
  });

  it("открывает выбор даты и времени, отправляет в API и сразу переводит карточку в «В плане»", async () => {
    renderIt();
    await screen.findByTestId("content-grid");
    fireEvent.click(within(cardOf("Карусель car-1")).getByTestId("to-mediaplan"));
    const dialog = await screen.findByTestId("to-mediaplan-dialog");
    expect(within(dialog).getByText("Отправить в медиаплан")).toBeInTheDocument();
    const def = mskParts(defaultPlanSlot(Date.now()));
    expect(within(dialog).getByTestId("to-mediaplan-date")).toHaveValue(def.date);
    expect(within(dialog).getByTestId("to-mediaplan-time")).toHaveValue("12:00");
    expect(within(dialog).getByTestId("to-mediaplan-chip-tomorrow")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-chip-in2"));
    fireEvent.change(within(dialog).getByTestId("to-mediaplan-time"), { target: { value: "18:30" } });
    const date = (within(dialog).getByTestId("to-mediaplan-date") as HTMLInputElement).value;
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-confirm"));
    const iso = mskIso(date, "18:30")!;
    await waitFor(() => expect(scheduleGeneratedContent).toHaveBeenCalledWith({ data: { id: "car-1", scheduledFor: iso } }));
    await waitFor(() => expect(screen.queryByTestId("to-mediaplan-dialog")).toBeNull());
    const btn = within(cardOf("Карусель car-1")).getByTestId("to-mediaplan");
    expect(btn).toHaveAttribute("data-planned", "true");
    expect(btn).toHaveTextContent("18:30");
  });

  it("ставит ролик без слота в план через перенос слота и не пускает время в прошлом", async () => {
    renderIt([reel("r1", "")]);
    const rbtn = await screen.findByTestId("to-mediaplan-reel");
    expect(rbtn).toHaveTextContent("В медиаплан");
    fireEvent.click(rbtn);
    const dialog = await screen.findByTestId("to-mediaplan-dialog");
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-chip-today"));
    fireEvent.change(within(dialog).getByTestId("to-mediaplan-time"), { target: { value: "00:00" } });
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-confirm"));
    expect(await within(dialog).findByTestId("to-mediaplan-error")).toHaveTextContent("Выбери время в будущем.");
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-chip-tomorrow"));
    fireEvent.change(within(dialog).getByTestId("to-mediaplan-time"), { target: { value: "09:00" } });
    fireEvent.click(within(dialog).getByTestId("to-mediaplan-confirm"));
    await waitFor(() => expect(rescheduleCalendarReel).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("to-mediaplan-reel")).toHaveAttribute("data-planned", "true"));
    expect(screen.getByTestId("to-mediaplan-reel")).toHaveTextContent("В плане");
  });

  it("монохром: без цветных акцентов, короткое тире и копирайт на «ты»", () => {
    const files = [
      "src/components/cabinet/ToMediaplan.tsx",
      "src/components/cabinet/MediaplanGenerated.tsx",
      "src/components/cabinet/MyContent.tsx",
      "src/components/cabinet/MyContentTabs.tsx",
      "src/components/cabinet/LibraryGrid.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/\b(?:bg|text|border|ring|from|to|via)-(?:emerald|green|lime|teal|sky|blue|indigo|violet|purple|fuchsia|yellow|amber|peach)\b/);
      expect(src, f).not.toMatch(/#2f80ff/i);
    }
    const copy = readFileSync("src/components/cabinet/ToMediaplan.tsx", "utf8");
    expect(copy).not.toContain("—");
    expect(copy).not.toMatch(/Выберите|Попробуйте/);
  });
});
