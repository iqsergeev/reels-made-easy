import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AutopilotMusicUiApi } from "@/components/cabinet/autopilot-music-context";
import { AutopilotMusicSettings } from "@/components/cabinet/AutopilotMusicSettings";
import { AutopilotMusicApiContext } from "@/components/cabinet/autopilot-music-context";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { DEFAULT_AUTOPILOT_MUSIC } from "@/lib/autopilot-music";

afterEach(cleanup);

const catalog = { search: vi.fn(), reconnectFacebook: vi.fn() };

function renderMusic(patch: Partial<AutopilotMusicUiApi> = {}) {
  const save = vi.fn(async () => ({ ok: true }));
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotMusicApiContext.Provider
        value={{
          value: DEFAULT_AUTOPILOT_MUSIC,
          editable: true,
          save,
          catalog,
          needFacebook: false,
          tiktokConnected: false,
          ...patch,
        }}
      >
        <AutopilotMusicSettings />
      </AutopilotMusicApiContext.Provider>
    </LangProvider>,
  );
  return save;
}

describe("AutopilotMusicSettings", () => {
  it("shows the three music modes next to Autopilot and saves a change", async () => {
    const save = renderMusic();
    expect(screen.getByTestId("autopilot-music")).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotMusic.trending)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotMusic.custom)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotMusic.none)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-music-trending"));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ mode: "trending", keepVideoSound: true, track: null }),
    );
  });

  it("hides the block when the migration is missing", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotMusicApiContext.Provider value={null}>
          <AutopilotPanel
            state={{ enabled: true, available: true, tomorrowReady: 1, tomorrowNeeded: 3, shortage: false }}
            onToggle={vi.fn()}
          />
        </AutopilotMusicApiContext.Provider>
      </LangProvider>,
    );
    expect(screen.queryByTestId("autopilot-music")).not.toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilot)).toBeInTheDocument();
  });
});
