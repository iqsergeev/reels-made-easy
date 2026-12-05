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
        connected={{ instagram: null, tiktok: null }}
        {...extra}
      />
    </LangProvider>,
  );
}

describe("WorkshopReelsList", () => {
  it("shows a stage badge on each reel and counts per stage", () => {
    wrap([
      { key: "batch-b2", stage: "producing", step: "montage", draft: null, batchId: "b2" },
      { key: "out-o1", stage: "ready", item: item() },
      { key: "out-o2", stage: "approved", item: item({ id: "o2", publishStatus: "scheduled" }) },
    ]);
    const badges = screen.getAllByTestId("workshop-stage-badge").map((b) => b.textContent);
    expect(badges).toEqual(["Производится", "Готов к подтверждению", "Подтверждён"]);
    expect(screen.getByTestId("workshop-count-producing").textContent).toContain("1");
    expect(screen.getByText("Монтаж видео")).toBeTruthy();
    expect(screen.getByTestId("workshop-approved-note").textContent).toMatch(/^Выйдет /);
  });

  it("«Подтвердить» without a connected network asks to connect one", () => {
    const onOpenProfile = vi.fn();
    wrap([{ key: "out-o1", stage: "ready", item: item() }], { onPublish: vi.fn(), onOpenProfile });
    fireEvent.click(screen.getByTestId("workshop-approve"));
    expect(screen.getByText(/Подключи соцсеть/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Подключить соцсеть" }));
    expect(onOpenProfile).toHaveBeenCalled();
  });

  it("«Подтвердить» with Instagram connected opens the confirm dialog and schedules on the slot", async () => {
    const onPublish = vi.fn(async () => ({ ok: true as const }));
    wrap([{ key: "out-o1", stage: "ready", item: item() }], {
      onPublish,
      connected: { instagram: { username: "me" }, tiktok: null },
    });
    fireEvent.click(screen.getByTestId("workshop-approve"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/Ролик выйдет по расписанию/)).toBeTruthy();
    const confirm = screen.getAllByRole("button", { name: /^Подтвердить$/ }).at(-1)!;
    fireEvent.click(confirm);
    await vi.waitFor(() => expect(onPublish).toHaveBeenCalled());
    expect((onPublish.mock.calls[0] as unknown as [{ mode: string; id: string }])[0]).toMatchObject(
      { id: "o1", mode: "schedule" },
    );
  });

  it("empty list explains the three stages", () => {
    wrap([]);
    expect(screen.getByTestId("workshop-list-empty").textContent).toContain("после «Собрать»");
  });
});
