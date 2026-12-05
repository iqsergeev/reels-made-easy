import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/cabinet/ReelPosterPreview", () => ({
  ReelPosterPreview: () => <div data-testid="poster" />,
}));

import { UnplannedReels, type PlanReels } from "@/components/cabinet/UnplannedReels";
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
  scheduledFor: "",
  publishStatus: "none",
  url: "https://x/o1.mp4",
  downloadUrl: "https://x/o1.mp4",
  approved: true,
  ...p,
});

function wrap(items: CabinetCalendarItem[], onPlan: PlanReels) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <UnplannedReels items={items} slots={["09:00", "13:00", "19:00"]} onPlan={onPlan} />
    </LangProvider>,
  );
}

describe("UnplannedReels", () => {
  it("renders nothing without unplanned reels", () => {
    wrap([], vi.fn());
    expect(screen.queryByTestId("mediaplan-unplanned")).toBeNull();
  });

  it("«В план» asks for the nearest slot of this reel only", async () => {
    const onPlan = vi.fn<PlanReels>(async () => ({ ok: true }));
    wrap([item(), item({ id: "o2" })], onPlan);
    expect(screen.getByText(/Ещё не в плане/)).toBeTruthy();
    fireEvent.click(screen.getAllByTestId("mediaplan-plan-nearest")[1]!);
    await waitFor(() => expect(onPlan).toHaveBeenCalledWith({ outputIds: ["o2"], mode: "nearest" }));
  });

  it("«Все в план» sends every reel, a full plan shows an error", async () => {
    const onPlan = vi.fn<PlanReels>(async () => ({ ok: false, error: "full" }));
    wrap([item(), item({ id: "o2" })], onPlan);
    fireEvent.click(screen.getByTestId("mediaplan-plan-all"));
    await waitFor(() => expect(onPlan).toHaveBeenCalledWith({ outputIds: ["o1", "o2"], mode: "nearest" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("«Выбрать время» plans at the chosen Moscow day and slot", async () => {
    const onPlan = vi.fn<PlanReels>(async () => ({ ok: true }));
    wrap([item()], onPlan);
    fireEvent.click(screen.getByTestId("mediaplan-plan-pick"));
    fireEvent.change(screen.getByTestId("mediaplan-plan-day"), { target: { value: "2030-01-10" } });
    fireEvent.click(screen.getByRole("radio", { name: "13:00" }));
    fireEvent.click(screen.getByTestId("mediaplan-plan-confirm"));
    await waitFor(() =>
      expect(onPlan).toHaveBeenCalledWith({ outputIds: ["o1"], mode: "at", at: "2030-01-10T10:00:00.000Z" }),
    );
  });
});
