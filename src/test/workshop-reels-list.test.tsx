import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/cabinet/ReelPosterPreview", () => ({
  ReelPosterPreview: () => <div data-testid="poster" />,
}));
vi.mock("@/lib/use-backing-poster", () => ({
  useBackingPosterSaver: () => undefined,
  sendBackingPoster: vi.fn(),
}));

import { WorkshopReelsList } from "@/components/cabinet/WorkshopReelsList";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

afterEach(() => cleanup());

const item = (p: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem => ({
  id: "o1",
  batchId: "b1",
  hook: "Три ошибки",
  caption: "",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  scheduledFor: "2026-12-06T15:00:00.000Z",
  publishStatus: "none",
  url: "https://x/o1.mp4",
  downloadUrl: "https://x/o1.mp4",
  createdAt: "2026-12-05T07:00:00.000Z",
  ...p,
});

function wrap(
  reels: Parameters<typeof WorkshopReelsList>[0]["reels"],
  extra: Partial<Parameters<typeof WorkshopReelsList>[0]> = {},
) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopReelsList
        reels={reels}
        backings={new Map()}
        {...extra}
      />
    </LangProvider>,
  );
}

describe("WorkshopReelsList", () => {
  it("shows a failed build as a card with «Собрать заново» that survives a reload", () => {
    const onRebuild = vi.fn();
    wrap([], {
      failed: [
        {
          id: "f1",
          path: "u/a.mp4",
          name: "a.mp4",
          size: 1,
          contentType: "video/mp4",
          hookText: "Три ошибки",
          caption: "",
          codeWord: "",
          reward: "",
          status: "draft",
          batchId: null,
          failed: true,
          builtAt: null,
          createdAt: "2026-12-11T07:00:00.000Z",
          autofillPending: false,
        },
      ],
      onRebuild,
    });
    expect(screen.getByTestId("workshop-failed-card").textContent).toContain("Не собралось");
    expect(screen.getByTestId("workshop-count-failed").textContent).toContain("1");
    fireEvent.click(screen.getByTestId("workshop-rebuild"));
    expect(onRebuild).toHaveBeenCalledWith("f1");
  });

  it("shows a stage badge on each reel and counts per stage", () => {
    wrap([
      { key: "batch-b2", stage: "producing", step: "montage", draft: null, batchId: "b2" },
      { key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) },
      { key: "out-o2", stage: "approved", item: item({ id: "o2", approved: true }) },
    ]);
    const badges = screen.getAllByTestId("workshop-stage-badge").map((b) => b.textContent);
    expect(badges).toEqual(["Производится", "Ждёт проверки", "В моём контенте"]);
    expect(screen.getByTestId("workshop-count-producing").textContent).toContain("1");
    expect(screen.getByText("Монтаж видео")).toBeTruthy();
    expect(screen.getByTestId("workshop-approved-note").textContent).toContain("Ролик в «Моём контенте»");
  });

  it("«Подтвердить» saves the edited caption and approves without publishing", async () => {
    const onApprove = vi.fn(async () => ({ ok: true as const }));
    const onSaveCaption = vi.fn(async (p: { caption: string }) => ({ ok: true as const, caption: p.caption }));
    wrap([{ key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "", caption: "Старое" }) }], {
      onApprove,
      onSaveCaption,
    });
    fireEvent.click(screen.getByTestId("workshop-caption-edit"));
    expect(screen.getByTestId("workshop-hook-note").textContent).toContain("вшит");
    fireEvent.change(screen.getByTestId("workshop-caption-input"), { target: { value: "Новое описание" } });
    fireEvent.click(screen.getByTestId("workshop-approve"));
    await vi.waitFor(() => expect(onApprove).toHaveBeenCalledWith("o1"));
    expect(onSaveCaption).toHaveBeenCalledWith(
      expect.objectContaining({ id: "o1", caption: "Новое описание" }),
    );
    // Никакого окна «Куда опубликовать».
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("«Подтвердить» without caption changes does not save the caption", async () => {
    const onApprove = vi.fn(async () => ({ ok: true as const }));
    const onSaveCaption = vi.fn();
    wrap([{ key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) }], {
      onApprove,
      onSaveCaption,
    });
    fireEvent.click(screen.getByTestId("workshop-approve"));
    await vi.waitFor(() => expect(onApprove).toHaveBeenCalled());
    expect(onSaveCaption).not.toHaveBeenCalled();
  });

  it("empty list hides the explanation card and has no «ушло в Библиотеку» line", () => {
    wrap([], { onOpenLibrary: vi.fn() });
    expect(screen.queryByTestId("workshop-list-empty")).toBeNull();
    expect(screen.getByTestId("workshop-list")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ролики в цехе" })).toBeNull();
    expect(screen.queryByTestId("workshop-recent-approved")).toBeNull();
    expect(screen.queryByText(/ушло роликов/)).toBeNull();
  });

  it("filters hook and scenario reels of the same product and labels the scenario text", () => {
    wrap([
      { key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) },
      {
        key: "out-o2",
        stage: "ready",
        item: item({ id: "o2", approved: false, scheduledFor: "", style: "scenario", hook: "Абзац 1\n\nАбзац 2" }),
      },
    ]);
    expect(screen.getByTestId("workshop-style-filter")).toBeTruthy();
    expect(screen.getAllByTestId("workshop-ready-card")).toHaveLength(2);
    fireEvent.click(screen.getByTestId("workshop-style-scenario"));
    expect(screen.getAllByTestId("workshop-ready-card")).toHaveLength(1);
    expect(screen.getByText("Текст ролика")).toBeTruthy();
    expect(screen.getAllByTestId("workshop-approve")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("workshop-style-hooks"));
    expect(screen.getAllByTestId("workshop-ready-card")).toHaveLength(1);
    expect(screen.getByText("Текст на видео")).toBeTruthy();
  });

  it("hides the type filter when there is only one type", () => {
    wrap([{ key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) }]);
    expect(screen.queryByTestId("workshop-style-filter")).toBeNull();
  });

  it("several reels waiting for review: one common «Подтвердить все» instead of a button on each card", async () => {
    const onApprove = vi.fn(async (_id: string) => ({ ok: true as const }));
    wrap(
      [
        { key: "out-o1", stage: "ready", item: item({ id: "o1", approved: false, scheduledFor: "" }) },
        { key: "out-o2", stage: "ready", item: item({ id: "o2", approved: false, scheduledFor: "" }) },
        { key: "out-o3", stage: "ready", item: item({ id: "o3", approved: false, scheduledFor: "" }) },
      ],
      { onApprove },
    );
    expect(screen.queryAllByTestId("workshop-approve")).toHaveLength(0);
    const all = screen.getByTestId("workshop-approve-all");
    expect(all.textContent).toContain("Подтвердить все (3)");
    fireEvent.click(all);
    await vi.waitFor(() => expect(onApprove).toHaveBeenCalledTimes(3));
    expect(onApprove.mock.calls.map((c) => c[0])).toEqual(["o1", "o2", "o3"]);
  });

  it("common approve saves the edited caption of a card before approving it", async () => {
    const onApprove = vi.fn(async () => ({ ok: true as const }));
    const onSaveCaption = vi.fn(async (p: { caption: string }) => ({ ok: true as const, caption: p.caption }));
    wrap(
      [
        { key: "out-o1", stage: "ready", item: item({ id: "o1", approved: false, scheduledFor: "", caption: "Старое" }) },
        { key: "out-o2", stage: "ready", item: item({ id: "o2", approved: false, scheduledFor: "" }) },
      ],
      { onApprove, onSaveCaption },
    );
    fireEvent.click(screen.getAllByTestId("workshop-caption-edit")[0]!);
    fireEvent.change(screen.getByTestId("workshop-caption-input"), { target: { value: "Новое" } });
    fireEvent.click(screen.getByTestId("workshop-approve-all"));
    await vi.waitFor(() => expect(onApprove).toHaveBeenCalledTimes(2));
    expect(onSaveCaption).toHaveBeenCalledWith(expect.objectContaining({ id: "o1", caption: "Новое" }));
  });

  it("a single reel keeps its own «Подтвердить», no common button", () => {
    wrap([{ key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) }], {
      onApprove: vi.fn(async () => ({ ok: true as const })),
    });
    expect(screen.getByTestId("workshop-approve")).toBeTruthy();
    expect(screen.queryByTestId("workshop-approve-all")).toBeNull();
  });
});

