import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { ReelsModeToggle } from "@/components/cabinet/ReelsModeToggle";
import { ReelsModeApiContext } from "@/components/cabinet/reels-mode-context";
import { LangProvider } from "@/lib/i18n";
import type { InstagramReelsModeApi } from "@/lib/instagram-trial";

afterEach(cleanup);

function renderWith(api: InstagramReelsModeApi | null) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReelsModeApiContext.Provider value={api}>
        <ReelsModeToggle idPrefix="test" />
      </ReelsModeApiContext.Provider>
    </LangProvider>,
  );
}

describe("ReelsModeToggle рядом с автопилотом", () => {
  it("switches feed → trial instantly, shows the caption and the auto graduation checkbox", async () => {
    const save = vi.fn(async () => ({ ok: true }));
    renderWith({ value: { mode: "feed", graduation: "SS_PERFORMANCE" }, editable: true, save });
    expect(
      screen.getByText("Пробные Reels сначала показываются тем, кто на тебя не подписан"),
    ).toBeTruthy();
    const sw = screen.getByRole("switch", { name: "Режим Reels: основная лента" });
    expect(screen.queryByRole("checkbox", { name: /автоматически/ })).toBeNull();
    fireEvent.click(sw);
    expect(save).toHaveBeenCalledWith({ mode: "trial", graduation: "SS_PERFORMANCE" });
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Режим Reels: пробный" })).toBeTruthy(),
    );
    const auto = screen.getByRole("checkbox", {
      name: "Перенести в основную ленту автоматически, если зайдёт",
    });
    await waitFor(() => expect(auto.hasAttribute("disabled")).toBe(false));
    fireEvent.click(auto);
    expect(save).toHaveBeenLastCalledWith({ mode: "trial", graduation: "MANUAL" });
  });

  it("rolls back on a failed save", async () => {
    const save = vi.fn(async () => ({ ok: false }));
    renderWith({ value: { mode: "feed", graduation: "SS_PERFORMANCE" }, editable: true, save });
    fireEvent.click(screen.getByRole("switch", { name: "Режим Reels: основная лента" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Не получилось сохранить. Попробуй ещё раз.",
      ),
    );
    expect(
      screen
        .getByRole("switch", { name: "Режим Reels: основная лента" })
        .getAttribute("data-state"),
    ).toBe("unchecked");
  });

  it("is hidden without the saved setting", () => {
    renderWith(null);
    expect(screen.queryByTestId("reels-mode-toggle")).toBeNull();
  });

  it("is no longer shown inside the autopilot panel", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ReelsModeApiContext.Provider
          value={{ value: { mode: "feed", graduation: "SS_PERFORMANCE" }, editable: true, save: vi.fn(async () => ({ ok: true })) }}
        >
          <AutopilotPanel
            state={{
              enabled: true,
              available: true,
              tomorrowReady: 0,
              tomorrowNeeded: 0,
              shortage: false,
            }}
            onToggle={() => {}}
          />
        </ReelsModeApiContext.Provider>
      </LangProvider>,
    );
    expect(screen.queryByTestId("reels-mode-toggle")).toBeNull();
    expect(screen.queryByRole("switch", { name: /Режим Reels/ })).toBeNull();
  });
});
