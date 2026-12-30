import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T09:00:00+03:00"));
});
afterAll(() => {
  vi.useRealTimers();
});
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";

const importReady = vi.fn(async (_arg: { data: FormData }) => ({ id: "o1", batchId: "b1" }));
vi.mock("@/lib/ready-upload.functions", () => ({
  importReady: (arg: { data: FormData }) => importReady(arg),
}));
vi.mock("@/lib/instagram-trial.functions", () => ({
  getInstagramReelsMode: vi.fn(async () => ({
    setting: { mode: "trial", graduation: "SS_PERFORMANCE" },
    editable: true,
  })),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

import { ReadyUpload } from "@/components/cabinet/ReadyUpload";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { CalendarReelCard } from "@/components/cabinet/CalendarReelCard";
import { ReelRescheduleControl } from "@/components/cabinet/ReelRescheduleControl";
import { LangProvider } from "@/lib/i18n";
import { keepsOriginalSound, isReadyUploadPath, parseVideoOptions } from "@/lib/video-mode";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const accounts = [
  {
    id: "avr",
    platform: "instagram" as const,
    username: "avrora.broker",
    autopilot: true,
    primary: true,
    connectedAt: "",
  },
];

function openUpload(busyTimes: string[] = []) {
  const publish = vi.fn(async () => ({ ok: true as const }));
  render(
    <PublishAccessContext.Provider
      value={{ enforced: false, accounts: {}, socialAccounts: accounts }}
    >
      <ReadyUpload
        day="2026-12-27"
        today="2026-12-26"
        slots={["09:00", "13:00", "18:00"]}
        busyTimes={busyTimes}
        connected={{ instagram: { username: "avrora.broker" }, tiktok: null }}
        en={false}
        publish={publish}
      />
    </PublishAccessContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Загрузить свой ролик" }));
  const file = new File([new Uint8Array(128)], "v.mp4", { type: "video/mp4" });
  fireEvent.change(screen.getByLabelText("MP4"), { target: { files: [file] } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Описание" } });
  return { publish };
}

afterEach(() => {
  cleanup();
  importReady.mockClear();
});

describe("Загрузка MP4: оригинальный звук и своё время", () => {
  it("переключатель «Сохранить оригинальный звук» включён по умолчанию и уходит в загрузку", async () => {
    openUpload();
    const box = screen.getByTestId("ready-upload-original-sound").querySelector("input")!;
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "13:00" }));
    fireEvent.click(screen.getByRole("button", { name: "Запланировать" }));
    await waitFor(() => expect(importReady).toHaveBeenCalled());
    const form = importReady.mock.calls[0]![0].data;
    expect(form.get("originalSound")).toBe("true");
    expect(form.get("reelsMode")).toBe("trial");
  });

  it("выключенный переключатель передаёт originalSound=false", async () => {
    openUpload();
    fireEvent.click(screen.getByTestId("ready-upload-original-sound").querySelector("input")!);
    fireEvent.click(screen.getByRole("button", { name: "13:00" }));
    fireEvent.click(screen.getByRole("button", { name: "Запланировать" }));
    await waitFor(() => expect(importReady).toHaveBeenCalled());
    expect(importReady.mock.calls[0]![0].data.get("originalSound")).toBe("false");
  });

  it("своё время позволяет поставить дополнительный MP4 в день, где три слота заняты", async () => {
    openUpload([
      "2026-12-27T06:00:00.000Z",
      "2026-12-27T10:00:00.000Z",
      "2026-12-27T15:00:00.000Z",
    ]);
    for (const s of ["09:00", "13:00", "18:00"])
      expect(screen.getByRole("button", { name: s })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Запланировать" })).toBeDisabled();
    fireEvent.change(screen.getByTestId("ready-upload-custom-time-input"), {
      target: { value: "15:30" },
    });
    const submit = screen.getByRole("button", { name: "Запланировать" });
    expect(submit).not.toBeDisabled();
    fireEvent.click(submit);
    await waitFor(() => expect(importReady).toHaveBeenCalled());
    expect(importReady.mock.calls[0]![0].data.get("at")).toBe("2026-12-27T12:30:00.000Z");
  });
});

describe("Оригинальный звук загруженного MP4", () => {
  it("распознаёт путь загруженного MP4 и хранит originalSound в video_options", () => {
    expect(isReadyUploadPath("u1/ready/abc.mp4")).toBe(true);
    expect(isReadyUploadPath("u1/out/abc.mp4")).toBe(false);
    expect(parseVideoOptions({ mode: "trial", music: "none", originalSound: true })).toEqual({
      mode: "trial",
      graduation: expect.anything(),
      music: "none",
      originalSound: true,
    });
    expect(parseVideoOptions({ originalSound: false })).toEqual({ originalSound: false });
  });

  it("у загруженного MP4 оригинал по умолчанию, выключенный переключатель возвращает обычную музыку", () => {
    expect(keepsOriginalSound(true, { mode: "trial" })).toBe(true);
    expect(keepsOriginalSound(true, { music: "none", originalSound: true })).toBe(true);
    expect(keepsOriginalSound(true, { originalSound: false })).toBe(false);
    expect(keepsOriginalSound(false, null)).toBe(false);
  });
});

const nowMs = new Date("2026-12-26T12:00:00+03:00").getTime();
function item(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    batchId: "22222222-2222-2222-2222-222222222222",
    hook: "",
    caption: "Описание",
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "cuts",
    scheduledFor: "2026-12-28T13:00:00+03:00",
    publishStatus: "scheduled",
    url: "",
    downloadUrl: "",
    publications: [
      {
        platform: "instagram",
        status: "scheduled",
        scheduledFor: "2026-12-28T13:00:00+03:00",
        zernioPostId: "p1",
      },
    ],
    ...over,
  };
}

function renderCard(
  it: CabinetCalendarItem,
  props: Partial<ComponentProps<typeof CalendarReelCard>> = {},
) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishAccessContext.Provider
        value={{ enforced: false, accounts: {}, socialAccounts: accounts }}
      >
        <CalendarReelCard
          item={it}
          nowMs={nowMs}
          timeControl="13:00"
          onSave={vi.fn(async () => ({ ok: true as const, caption: "", codeWord: "", reward: "" }))}
          connected={{ instagram: { username: "avrora.broker" }, tiktok: null }}
          onPublish={vi.fn(async () => ({ ok: true as const }))}
          {...props}
        />
      </PublishAccessContext.Provider>
    </LangProvider>,
  );
}

describe("Карточка загруженного MP4 в медиаплане", () => {
  it("показывает «Опубликовать», даже если MP4 уже стоит в отложенной публикации", () => {
    renderCard(
      item({
        readyUpload: true,
        videoOptions: { mode: "trial", music: "none", originalSound: true },
      }),
    );
    expect(screen.getAllByRole("button", { name: "Опубликовать" }).length).toBeGreaterThan(0);
  });

  it("у обычного ролика в отложенной публикации кнопки «Опубликовать» по-прежнему нет", () => {
    renderCard(item());
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
  });

  it("у вышедшего MP4 кнопки «Опубликовать» нет", () => {
    renderCard(
      item({
        readyUpload: true,
        publishStatus: "published",
        publications: [
          { platform: "instagram", status: "published", scheduledFor: "2026-12-28T13:00:00+03:00" },
        ],
      }),
    );
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
  });
});

describe("Изменить дату и время ролика", () => {
  it("сохраняет выбранные дату и произвольное время по Москве", async () => {
    const reschedule = vi.fn(
      async ({ data }: { data: { outputId: string; scheduledFor: string } }) => ({
        ok: true as const,
        scheduledFor: data.scheduledFor,
      }),
    );
    const onRescheduled = vi.fn();
    render(
      <ReelRescheduleControl
        outputId="o1"
        scheduledFor="2026-12-28T10:00:00.000Z"
        today="2026-12-26"
        en={false}
        reschedule={reschedule}
        onRescheduled={onRescheduled}
      />,
    );
    fireEvent.click(screen.getByTestId("reel-reschedule-open"));
    expect((screen.getByTestId("reel-reschedule-time") as HTMLInputElement).value).toBe("13:00");
    fireEvent.change(screen.getByTestId("reel-reschedule-date"), {
      target: { value: "2026-12-27" },
    });
    fireEvent.change(screen.getByTestId("reel-reschedule-time"), { target: { value: "15:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(reschedule).toHaveBeenCalled());
    expect(reschedule.mock.calls[0]![0].data).toEqual({
      outputId: "o1",
      scheduledFor: "2026-12-27T12:30:00.000Z",
    });
    await waitFor(() =>
      expect(onRescheduled).toHaveBeenCalledWith("o1", "2026-12-27T12:30:00.000Z"),
    );
  });
});
