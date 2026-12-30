import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const m = vi.hoisted(() => ({
  list: vi.fn(),
  scheduleGen: vi.fn(),
  reschedule: vi.fn(),
  scheduleCarousel: vi.fn(),
  importCarousel: vi.fn(),
}));

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: m.list,
  createGeneration: vi.fn(),
  setGeneratedHidden: vi.fn(),
  scheduleGeneratedContent: m.scheduleGen,
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
  createServerFn: () => ({
    middleware: function () {
      return this;
    },
    inputValidator: function () {
      return this;
    },
    handler: (fn: unknown) => fn,
  }),
}));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));
vi.mock("@/lib/calendar-reel.functions", () => ({
  rescheduleCalendarReel: m.reschedule,
  unscheduleCalendarReel: vi.fn(),
  deleteCalendarReel: vi.fn(),
}));
vi.mock("@/lib/ready-upload.functions", () => ({ importReady: vi.fn() }));
vi.mock("@/lib/instagram-trial.functions", async (original) => ({
  ...(await original<object>()),
  getInstagramReelsMode: vi.fn(async () => ({ setting: { mode: "feed", graduation: "MANUAL" } })),
}));
vi.mock("@/lib/carousel-import.functions", () => ({ importReadyCarousel: m.importCarousel }));
vi.mock("@/lib/carousel-publish.functions", () => ({
  getCarouselPublishAccounts: vi.fn(async () => ({
    hasKey: true,
    accounts: [{ id: "ig1", platform: "instagram", username: "first", covered: true }],
  })),
  publishCarouselNow: vi.fn(),
  scheduleCarouselPublish: m.scheduleCarousel,
  syncCarouselPublishStatus: vi.fn(),
}));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { GeneratedItem } from "@/lib/content.functions";
import { mskDayOffset, mskIso } from "@/lib/mediaplan-send";

const tomorrow = mskDayOffset(Date.now(), 1);
const at = mskIso(tomorrow, "15:30")!;

const reel: CabinetCalendarItem = {
  id: "r1",
  batchId: "b1",
  hook: "Готовый ролик",
  kind: "regular",
  caption: "Готовый ролик",
  codeWord: "",
  reward: "",
  lang: "ru",
  scheduledFor: "",
  publishStatus: "draft",
  url: "/video.mp4",
  posterUrl: "/poster.jpg",
  downloadUrl: "",
};
const planned: CabinetCalendarItem = {
  ...reel,
  id: "r2",
  hook: "Уже в очереди",
  scheduledFor: mskIso(tomorrow, "09:00")!,
  publishStatus: "scheduled",
};
const carousel = (id: string, title: string): GeneratedItem => ({
  id,
  kind: "carousel",
  model: "carousel-designer",
  prompt: title,
  params: {
    carousel: JSON.stringify({ slides: [{ title }, { title: "Второй" }], caption: title }),
  },
  status: "ready",
  url: null,
  live: false,
  aspect: null,
  hidden: false,
  createdAt: new Date().toISOString(),
});
const generatedVideo: GeneratedItem = {
  ...carousel("g1", "Сгенерированное видео"),
  kind: "video",
  model: "video",
  params: {},
  url: "/generated.mp4",
  posterUrl: "/generated.jpg",
};

function setup(items: CabinetCalendarItem[] = [reel, planned]) {
  const onCreate = vi.fn();
  const onPublish = vi.fn(async () => ({ ok: true as const }));
  const onReelPlanned = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishAccessContext.Provider
        value={{
          enforced: false,
          accounts: {},
          socialAccounts: [
            {
              id: "ig1",
              platform: "instagram",
              username: "first",
              autopilot: true,
              primary: true,
              connectedAt: "",
            },
            {
              id: "ig2",
              platform: "instagram",
              username: "second",
              autopilot: true,
              primary: false,
              connectedAt: "",
            },
          ],
        }}
      >
        <AutopostCalendar
          tab="calendar"
          items={items}
          autopostActive={false}
          onOpenProfile={() => undefined}
          onCreate={onCreate}
          onAddReels={onCreate}
          connected={{ instagram: { username: "first" }, tiktok: null }}
          onPublish={onPublish}
          onReelPlanned={onReelPlanned}
        />
      </PublishAccessContext.Provider>
    </LangProvider>,
  );
  return { onCreate, onPublish, onReelPlanned };
}

const startUrl = window.location.href;
function add() {
  fireEvent.click(screen.getByTestId("mediaplan-mobile-add"));
  return screen.getByRole("dialog", { name: "Добавить в медиаплан" });
}
function setTime() {
  const dialog = screen.getByTestId("mediaplan-add-dialog");
  fireEvent.change(within(dialog).getByLabelText("Дата"), { target: { value: tomorrow } });
  fireEvent.change(within(dialog).getByLabelText("Время (МСК)"), { target: { value: "15:30" } });
}

beforeEach(() => {
  vi.clearAllMocks();
  m.list.mockResolvedValue({
    ok: true,
    items: [carousel("c1", "Моя карусель"), generatedVideo],
    live: false,
  });
  m.reschedule.mockImplementation(async ({ data }: { data: { scheduledFor: string } }) => ({
    ok: true,
    scheduledFor: data.scheduledFor,
    publishStatus: "draft",
  }));
  m.scheduleGen.mockImplementation(async ({ data }: { data: { scheduledFor: string } }) => ({
    ok: true,
    scheduledFor: data.scheduledFor,
  }));
  m.scheduleCarousel.mockImplementation(async ({ data }: { data: { scheduledFor: string } }) => ({
    ok: true,
    scheduledFor: data.scheduledFor,
    params: {
      ...carousel("c1", "Моя карусель").params,
      mediaplan_at: data.scheduledFor,
      publish_status: "scheduled",
    },
  }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

describe("Медиаплан: добавление на месте", () => {
  it("открывает выбор на месте и не уводит в новый чат", () => {
    const { onCreate } = setup();
    const dialog = add();
    expect(
      within(dialog).getByRole("button", { name: /Выбрать из «Моего контента»/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /Загрузить свой ролик/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /Загрузить готовую карусель/ }),
    ).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe(new URL(startUrl).pathname);
    expect(screen.getAllByRole("button", { name: /Загрузить свой ролик/ })).toHaveLength(1);
  });

  it("планирует готовый ролик на выбранное время и в выбранный аккаунт", async () => {
    const { onCreate, onPublish, onReelPlanned } = setup();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-content"));
    fireEvent.click(await screen.findByTestId("mediaplan-add-item-reel:r1"));
    setTime();
    const accounts = screen.getByTestId("mediaplan-add-accounts");
    fireEvent.click(within(accounts).getByRole("checkbox", { name: /@first/ }));
    fireEvent.click(screen.getByTestId("mediaplan-add-submit"));
    await waitFor(() => expect(screen.queryByTestId("mediaplan-add-dialog")).toBeNull());
    expect(m.reschedule).toHaveBeenCalledWith({ data: { outputId: "r1", scheduledFor: at } });
    expect(onReelPlanned).toHaveBeenCalledWith("r1", at);
    expect(onPublish).toHaveBeenCalledWith({
      id: "r1",
      batchId: "b1",
      platforms: ["instagram"],
      accountIds: ["ig2"],
      mode: "schedule",
    });
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("не публикует ролик, если время не удалось сохранить", async () => {
    m.reschedule.mockResolvedValue({ ok: false, error: "busy" });
    const { onPublish } = setup();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-content"));
    fireEvent.click(await screen.findByTestId("mediaplan-add-item-reel:r1"));
    setTime();
    fireEvent.click(screen.getByTestId("mediaplan-add-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Это время уже занято");
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("ставит сгенерированное видео в медиаплан", async () => {
    setup();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-content"));
    fireEvent.click(await screen.findByTestId("mediaplan-add-item-gen:g1"));
    setTime();
    fireEvent.click(screen.getByTestId("mediaplan-add-submit"));
    await waitFor(() => expect(screen.queryByTestId("mediaplan-add-dialog")).toBeNull());
    expect(m.scheduleGen).toHaveBeenCalledWith({ data: { id: "g1", scheduledFor: at } });
  });

  it("открывает загрузку своего ролика без дублирующей кнопки на странице", async () => {
    const { onCreate } = setup();
    expect(screen.queryByRole("button", { name: /Загрузить свой ролик/ })).toBeNull();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-video"));
    expect(await screen.findByRole("dialog", { name: "Загрузить свой ролик" })).toBeInTheDocument();
    expect(screen.getByLabelText("MP4")).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("планирует выбранную карусель", async () => {
    setup();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-content"));
    fireEvent.click(await screen.findByTestId("mediaplan-add-item-gen:c1"));
    const dialog = await screen.findByTestId("carousel-publish-dialog");
    const submit = await within(dialog).findByTestId("carousel-publish-submit");
    fireEvent.click(submit);
    await waitFor(() => expect(m.scheduleCarousel).toHaveBeenCalledTimes(1));
    expect(m.scheduleCarousel.mock.calls[0]![0].data.id).toBe("c1");
    await waitFor(() => expect(screen.queryByTestId("carousel-publish-dialog")).toBeNull());
  });

  it("после загрузки готовой карусели сразу открывает планирование", async () => {
    URL.createObjectURL = vi.fn(() => "blob:slide");
    URL.revokeObjectURL = vi.fn();
    m.importCarousel.mockResolvedValue({ ok: true, carouselId: "c2", duplicate: false });
    const { onCreate } = setup();
    add();
    fireEvent.click(screen.getByTestId("mediaplan-add-carousel"));
    const imp = screen.getByTestId("carousel-import-dialog");
    const input = imp.querySelector('input[type="file"]')!;
    fireEvent.change(input, {
      target: {
        files: [
          new File(["a"], "1.png", { type: "image/png" }),
          new File(["b"], "2.png", { type: "image/png" }),
        ],
      },
    });
    m.list.mockResolvedValue({ ok: true, items: [carousel("c2", "Новая карусель")], live: false });
    fireEvent.click(within(imp).getByTestId("carousel-import-submit"));
    const dialog = await screen.findByTestId("carousel-publish-dialog");
    fireEvent.click(await within(dialog).findByTestId("carousel-publish-submit"));
    await waitFor(() => expect(m.scheduleCarousel).toHaveBeenCalledTimes(1));
    expect(m.scheduleCarousel.mock.calls[0]![0].data.id).toBe("c2");
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("в пустом медиаплане тоже открывает добавление на месте", () => {
    const { onCreate } = setup([]);
    fireEvent.click(within(screen.getByTestId("mediaplan-empty")).getByRole("button"));
    expect(screen.getByTestId("mediaplan-add-dialog")).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });
});
