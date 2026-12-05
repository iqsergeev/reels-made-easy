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
  it("shows a stage badge on each reel and counts per stage", () => {
    wrap([
      { key: "batch-b2", stage: "producing", step: "montage", draft: null, batchId: "b2" },
      { key: "out-o1", stage: "ready", item: item({ approved: false, scheduledFor: "" }) },
      { key: "out-o2", stage: "approved", item: item({ id: "o2", approved: true }) },
    ]);
    const badges = screen.getAllByTestId("workshop-stage-badge").map((b) => b.textContent);
    expect(badges).toEqual(["Производится", "Ждёт проверки", "В библиотеке"]);
    expect(screen.getByTestId("workshop-count-producing").textContent).toContain("1");
    expect(screen.getByText("Монтаж видео")).toBeTruthy();
    expect(screen.getByTestId("workshop-approved-note").textContent).toContain("Ролик в «Библиотеке»");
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

  it("shows how many reels already went to the library", () => {
    const onOpenLibrary = vi.fn();
    wrap([], { recentApproved: 3, onOpenLibrary });
    expect(screen.getByTestId("workshop-recent-approved").textContent).toContain("3");
    fireEvent.click(screen.getByRole("button", { name: /Открыть «Библиотеку»/ }));
    expect(onOpenLibrary).toHaveBeenCalled();
  });

  it("empty list explains the three stages", () => {
    wrap([]);
    expect(screen.getByTestId("workshop-list-empty").textContent).toContain("после «Собрать»");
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
});
