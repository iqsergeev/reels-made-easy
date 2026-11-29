import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/cabinet.functions", () => ({ publishOutputs: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

import { BatchReady } from "@/components/cabinet/BatchReady";
import { readySummary } from "@/lib/ready-summary";
import { CalendarReelCard, type CalendarDeleteResult } from "@/components/cabinet/CalendarReelCard";
import type { CabinetCalendarItem, CabinetOutput } from "@/lib/cabinet.functions";
import { calendarDeleteBlock } from "@/lib/calendar-reel-delete";
import { PERIODS } from "@/lib/cabinet-content";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { AUTH_COPY } from "@/lib/auth-copy";

function out(i: number, scheduledFor: string | null = "2026-11-17T06:00:00.000Z"): CabinetOutput {
  return {
    id: `o${i}`,
    sequence: i,
    hook: `Хук ${i}`,
    caption: "Напиши «ГАЙД» в комментариях",
    url: `https://example.test/${i}.mp4`,
    downloadUrl: `https://example.test/${i}.mp4?download`,
    publishStatus: "none",
    scheduledFor,
    kind: "regular",
  };
}

function renderReady(
  outputs: CabinetOutput[],
  extra: Partial<Parameters<typeof BatchReady>[0]> = {},
) {
  const onOpenCalendar = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <BatchReady
        plan="active"
        period={PERIODS[0]!}
        batchId="00000000-0000-0000-0000-000000000000"
        outputs={outputs}
        totalOutputs={outputs.length}
        nicheLabel="Эксперт"
        onChanged={() => undefined}
        onNewBatch={() => undefined}
        onOpenProfile={() => undefined}
        onOpenCalendar={onOpenCalendar}
        {...extra}
      />
    </LangProvider>,
  );
  return { onOpenCalendar };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ready reels go to the calendar on their own", () => {
  it("Russian plural forms of the summary line", () => {
    expect(ru.ready.addedToCalendar(1)).toBe("1 ролик добавлен в медиаплан");
    expect(ru.ready.addedToCalendar(2)).toBe("2 ролика добавлено в медиаплан");
    expect(ru.ready.addedToCalendar(4)).toBe("4 ролика добавлено в медиаплан");
    expect(ru.ready.addedToCalendar(5)).toBe("5 роликов добавлено в медиаплан");
    expect(ru.ready.addedToCalendar(11)).toBe("11 роликов добавлено в медиаплан");
    expect(ru.ready.addedToCalendar(21)).toBe("21 ролик добавлен в медиаплан");
    expect(ru.ready.addedToCalendar(22)).toBe("22 ролика добавлено в медиаплан");
    expect(en.ready.addedToCalendar(1)).toBe("1 reel added to the media plan");
    expect(en.ready.addedToCalendar(5)).toBe("5 reels added to the media plan");
  });

  it("has no eyebrow, heading, calendar card or large upload button", () => {
    renderReady([out(1), out(2), out(3), out(4), out(5)]);
    expect(screen.queryByText("5 роликов добавлено в медиаплан")).toBeNull();
    expect(screen.queryByRole("button", { name: /Открыть медиаплан/ })).toBeNull();
    expect(screen.queryByText(ru.ready.calendarHint)).toBeNull();
    expect(screen.queryByText(ru.ready.eyebrowDemo)).toBeNull();
    expect(screen.queryByText(/ГАЙД/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Сохранить/ })).toBeNull();
    expect(document.querySelectorAll("video")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Загрузить ещё подложки/ })).toBeNull();
  });

  it("demo with base videos left: no large upload button, upload starts from the row ref", () => {
    const onNewBatch = vi.fn();
    const uploadMoreRef = { current: null as (() => void) | null };
    renderReady([out(1)], { plan: "demo", demoRemaining: 2, onNewBatch, uploadMoreRef });
    expect(screen.queryByText("Демо-ролики")).toBeNull();
    expect(screen.queryByRole("button", { name: /Загрузить ещё подложки/ })).toBeNull();
    uploadMoreRef.current?.();
    expect(onNewBatch).toHaveBeenCalledTimes(1);
  });

  it("reels without a slot get a message and a download, not a silent loss", () => {
    renderReady([out(1), out(2, null)]);
    expect(screen.getByText(/1 ролик пока без даты/)).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /Сохранить/ });
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toMatch(/^https:\/\/example\.test\/2\.mp4\?download=reel.*\.mp4$/);
    expect(readySummary([out(1), out(2, null)]).unslotted.map((o) => o.id)).toEqual(["o2"]);
  });

  it("paid without Instagram: the line still says what is missing", () => {
    renderReady([out(1)], { autopostActive: true, instagramConnected: false });
    expect(screen.getByText(ru.ready.needInstagram)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Опубликовать все/ })).toBeNull();
  });

  it("paid with Instagram does not show «Опубликовать все по расписанию»", () => {
    renderReady([out(1)], { autopostActive: true, instagramConnected: true });
    expect(screen.queryByRole("button", { name: /Опубликовать все/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Загрузить ещё подложки/ })).toBeNull();
  });

  it("new copy has no long dash", () => {
    const texts = [ru, en].flatMap((d) => [
      d.ready.addedToCalendar(5),
      d.ready.noSlot(1),
      d.ready.noSlot(3),
      d.ready.openCalendar,
      d.ready.calendarHint,
      d.ready.needInstagram,
      d.page.stillInWork(2),
      d.calendar.watch,
      d.calendar.download,
      d.calendar.delete,
      d.calendar.deleteConfirm,
      d.calendar.deleteYes,
      d.calendar.deleteNo,
      d.calendar.deleteError,
      d.calendar.deleteLockedScheduled,
    ]);
    expect(texts.filter((s) => s.includes("—") || s.includes("–"))).toEqual([]);
  });
});

describe("calendar day: watch, download, delete", () => {
  const nowMs = new Date("2026-11-16T12:00:00+03:00").getTime();
  function item(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
    return {
      id: "11111111-1111-1111-1111-111111111111",
      hook: "Хук",
      caption: "Описание",
      codeWord: "",
      reward: "",
      lang: "ru",
      kind: "regular",
      scheduledFor: "2026-11-16T18:00:00+03:00",
      publishStatus: "none",
      url: "https://example.test/r.mp4",
      downloadUrl: "https://example.test/r.mp4?download",
      ...over,
    };
  }
  function renderCard(
    it: CabinetCalendarItem,
    onDelete = vi.fn(async (_id: string): Promise<CalendarDeleteResult> => ({ ok: true })),
  ) {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard
          item={it}
          nowMs={nowMs}
          timeControl="18:00"
          onSave={vi.fn()}
          onDelete={onDelete}
        />
      </LangProvider>,
    );
    return { onDelete };
  }

  it("has «Смотреть» and «Сохранить»", () => {
    renderCard(item());
    expect(screen.getByRole("button", { name: /Смотреть/ })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Сохранить/ });
    const href = new URL(link.getAttribute("href")!);
    expect(href.origin + href.pathname).toBe("https://example.test/r.mp4");
    expect(href.searchParams.get("download")).toMatch(/^reel.*\.mp4$/);
    expect(link).toHaveAttribute("download", href.searchParams.get("download")!);
    expect(link).not.toHaveAttribute("target");
  });

  it("asks before deleting and calls the server", async () => {
    const { onDelete } = renderCard(item());
    fireEvent.click(screen.getByRole("button", { name: /Удалить/ }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText(/Удалить ролик из медиаплана\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Да, удалить/ }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(item().id));
  });

  it("does not offer delete for a reel already queued on Instagram", () => {
    renderCard(item({ publishStatus: "scheduled" }));
    expect(screen.queryByRole("button", { name: /Удалить/ })).toBeNull();
    expect(calendarDeleteBlock("scheduled")).toBe("scheduled");
    expect(calendarDeleteBlock("published")).toBeNull();
    expect(calendarDeleteBlock("none")).toBeNull();
  });

  it("shows an error when the server refuses", async () => {
    renderCard(
      item(),
      vi.fn(async (_id: string): Promise<CalendarDeleteResult> => ({
        ok: false,
        error: "scheduled",
      })),
    );
    fireEvent.click(screen.getByRole("button", { name: /Удалить/ }));
    fireEvent.click(screen.getByRole("button", { name: /Да, удалить/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.calendar.deleteLockedScheduled);
  });
});

describe("no «партия» in the cabinet copy", () => {
  /** Все строки словаря: функции вызываем с разными числами и строками. */
  function texts(v: unknown, out: string[] = []): string[] {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") {
      for (const n of [1, 2, 5]) {
        try {
          texts((v as (...a: unknown[]) => unknown)(n, n), out);
          texts((v as (...a: unknown[]) => unknown)("12:00", n), out);
        } catch {
          // Функция с другими аргументами: пропускаем этот вызов.
        }
      }
    } else if (Array.isArray(v)) v.forEach((x) => texts(x, out));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => texts(x, out));
    return out;
  }

  it("ru cabinet strings do not contain «парти»", () => {
    const ruTexts = texts(ru);
    expect(ruTexts.length).toBeGreaterThan(100);
    expect(ruTexts.filter((s) => /парти/i.test(s))).toEqual([]);
    expect(texts(AUTH_COPY.ru).filter((s) => /парти/i.test(s))).toEqual([]);
  });

  it("en cabinet strings do not say «batch»", () => {
    expect(texts(en).filter((s) => /batch/i.test(s))).toEqual([]);
    expect(texts(AUTH_COPY.en).filter((s) => /batch/i.test(s))).toEqual([]);
  });

  it("the upload button says «Собрать видео»", () => {
    expect(ru.upload.build).toBe("Собрать видео");
    expect(ru.page.stillInWork(2)).toBe(
      "Ещё в работе: 2. Когда ролики соберутся, они сами встанут в медиаплан.",
    );
  });
});
