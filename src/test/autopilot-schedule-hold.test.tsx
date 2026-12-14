import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { assignCalendarSlots, DEFAULT_SLOT_TIMES } from "@/lib/calendar-slots";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@/lib/zernio-key.server", () => ({
  // Выбор ключа покрыт в zernio-key.test.ts; здесь ключ - из окружения теста.
  zernioKeyOf: async () => process.env["ZERNIO_API_KEY"] || undefined,
  loadUserZernioKey: async () => process.env["ZERNIO_API_KEY"] || null,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

const gate = vi.hoisted(() => ({ flag: true, unlocked: false, calls: [] as string[], posts: 0 }));

vi.mock("@/lib/zernio.server", () => ({
  createVideoPost: vi.fn(async () => {
    gate.posts += 1;
    return { id: "p1" };
  }),
}));
vi.mock("@/lib/gallery-autopilot.server", () => ({
  loadAutopilotFlag: vi.fn(async () => ({
    available: true,
    enabled: gate.flag && gate.unlocked,
    unlocked: gate.unlocked,
    autoPublish: true,
  })),
}));

const now = new Date("2026-11-16T12:00:00+03:00");

function item(over: Partial<CabinetCalendarItem> & { scheduledFor: string }): CabinetCalendarItem {
  return {
    id: over.id ?? `id-${over.scheduledFor}`,
    hook: "Хук ролика",
    caption: "Описание ролика",
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "regular" as never,
    publishStatus: "none",
    url: "",
    downloadUrl: "",
    ...over,
  };
}

function renderCal(items: CabinetCalendarItem[], autopilot?: { enabled: boolean; locked?: boolean }) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopostCalendar
        tab="calendar"
        items={items}
        autopostActive
        username="demo"
        onOpenProfile={() => {}}
        onCreate={() => {}}
        now={now}
        {...(autopilot
          ? {
              autopilot: {
                available: true,
                tomorrowReady: 0,
                tomorrowNeeded: 3,
                shortage: false,
                onOpen: () => {},
                ...autopilot,
              },
            }
          : {})}
      />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

const planned = item({ id: "a", scheduledFor: "2026-11-17T09:00:00+03:00" });
const queued = item({ id: "b", scheduledFor: "2026-11-18T09:00:00+03:00", publishStatus: "scheduled" });

describe("медиаплан: метка у даты, пока автопилот выключен или закрыт", () => {
  it("выключен: метка «Опубликуется после включения автопилота» у дня с роликом, без условий", () => {
    renderCal([planned], { enabled: false });
    const notes = screen.getAllByTestId("mediaplan-hold");
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(n).toHaveTextContent(ru.mediaplan.holdLabel);
    expect(screen.queryByTestId("mediaplan-hold-locked")).toBeNull();
    expect(ru.mediaplan.holdLabel).toBe("Опубликуется после включения автопилота публикации");
  });

  it("закрыт: рядом подсказка про условия", () => {
    renderCal([planned], { enabled: false, locked: true });
    expect(screen.getAllByTestId("mediaplan-hold-locked")[0]).toHaveTextContent(ru.backings.autopilotLockedHint);
  });

  it("включён: метки нет", () => {
    renderCal([planned], { enabled: true });
    expect(screen.queryByTestId("mediaplan-hold")).toBeNull();
  });

  it("ролик уже в очереди сети (поставлен вручную): метки нет", () => {
    renderCal([queued], { enabled: false });
    expect(screen.queryByTestId("mediaplan-hold")).toBeNull();
  });

  it("текст метки: на «ты», короткое тире", () => {
    expect(ru.mediaplan.holdLabel).not.toMatch(/[—–]|\bвы\b|\bваш/i);
  });
});

describe("сервер: без автопилота в Zernio ничего не уходит", () => {
  beforeEach(() => {
    process.env["ZERNIO_API_KEY"] = "test-key";
    gate.posts = 0;
  });

  function fakeAdmin() {
    const q: Record<string, unknown> = {};
    const chain = () => q;
    for (const m of ["select", "eq", "in", "gt", "not", "order", "limit"]) q[m] = chain;
    q["maybeSingle"] = async () => ({ data: null, error: null });
    q["then"] = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
    return { from: () => q, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) } };
  }

  it("автопилот выключен: autoScheduleFreshOutputs пропускает все ролики и не зовёт Zernio", async () => {
    gate.flag = false;
    gate.unlocked = true;
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({ admin: fakeAdmin() as never, userId: "u", outputIds: ["a", "b"] });
    expect(res).toEqual({ scheduled: 0, skipped: 2 });
    expect(gate.posts).toBe(0);
  });

  it("автопилот закрыт (условия не выполнены): тоже ничего не уходит", async () => {
    gate.flag = true;
    gate.unlocked = false;
    const { autoScheduleFreshOutputs, scheduleSlottedAutopilotOutputs } = await import("@/lib/auto-schedule.server");
    expect(await autoScheduleFreshOutputs({ admin: fakeAdmin() as never, userId: "u", outputIds: ["a"] })).toEqual({
      scheduled: 0,
      skipped: 1,
    });
    expect(await scheduleSlottedAutopilotOutputs({ admin: fakeAdmin() as never, userId: "u" })).toEqual({
      scheduled: 0,
      skipped: 0,
    });
    expect(gate.posts).toBe(0);
  });

  it("каждая автопостановка идёт через проверку автопилота", () => {
    const src = readFileSync("src/lib/auto-schedule.server.ts", "utf8");
    expect(src.match(/autopilotAllowsPublishing\(/g)?.length).toBeGreaterThanOrEqual(3);
    const fresh = src.slice(src.indexOf("export async function autoScheduleFreshOutputs"));
    expect(fresh.indexOf("autopilotAllowsPublishing(")).toBeLessThan(fresh.indexOf("createVideoPost"));
  });
});

describe("включение автопилота: просроченные ролики переезжают по правилам медиаплана", () => {
  it("пропущенные встают на ближайшие свободные слоты по одному, после последнего занятого, без «свалки»", () => {
    const reels = [
      { id: "m1", scheduledFor: "2026-11-10T09:00:00+03:00", publishStatus: "none" },
      { id: "m2", scheduledFor: "2026-11-10T13:00:00+03:00", publishStatus: "none" },
      { id: "m3", scheduledFor: "2026-11-11T09:00:00+03:00", publishStatus: "none" },
      { id: "keep", scheduledFor: "2026-11-17T13:00:00+03:00", publishStatus: "none" },
      { id: "m4", scheduledFor: "2026-11-12T09:00:00+03:00", publishStatus: "none" },
    ];
    const out = assignCalendarSlots(reels, now, 90, DEFAULT_SLOT_TIMES);
    const moved = out.filter((r) => r.movedFrom);
    expect(moved.map((r) => r.id)).toEqual(["m1", "m2", "m3", "m4"]);
    const times = moved.map((r) => Date.parse(r.scheduledFor));
    expect(new Set(times).size).toBe(times.length);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    for (const t of times) expect(t).toBeGreaterThan(now.getTime());
    // Уже стоящий в будущем ролик не двигается, а перенесённые идут после него.
    expect(out.find((r) => r.id === "keep")).toMatchObject({ assigned: false });
    expect(Math.min(...times)).toBeGreaterThan(Date.parse("2026-11-17T13:00:00+03:00"));
  });

  it("при включении сервер сначала переносит пропущенные, потом ставит слоты в Zernio", () => {
    const src = readFileSync("src/lib/gallery-autopilot.functions.ts", "utf8");
    const place = src.indexOf("placeAutopilotReadyOutputs(context.userId)");
    const slotted = src.indexOf("scheduleSlottedAutopilotOutputs({ admin: supabaseAdmin");
    expect(place).toBeGreaterThan(-1);
    expect(place).toBeLessThan(slotted);
  });
});
